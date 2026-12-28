# =========================
# INCOME & EXPENSE (BRD 6.3, 4.3)
# - Hanya transaksi milik sendiri yang bisa dibuat/diubah/di-void; transaksi pasangan read-only
# - VSOURCE MANUAL saja yang bisa diubah di sini (INSTALLMENT/TRFFEE/RECUR/SPLIT dikelola modulnya)
# - Kategori DEBT tidak boleh dipakai expense manual
# =========================
from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date, wib_start
from services.transaction.txn_common import (TxnError, check_date, clean_note, clean_reason, parse_date)
from services.period import period_service as prd
from services.transaction import txn_options as txo
from services.wallet import wallet_source as ws
from services.wallet.wallet_service import reserved_by_wallet, wallet_balances

sCOL = "MYFFAFIN_TXNTRANS"
sCOL_W = "MYFFAFIN_MSTWALLETS"
sCOL_C = "MYFFAFIN_MSTCATEGRS"


def categories(vDb) -> list[dict]:
    return [{"CategoryId": v["ICATID"], "Name": v["VCATNM"], "Type": v["VCATTYPE"]}
            for v in vDb[sCOL_C].find({"BACTIVE": "Y"}).sort([("VCATTYPE", 1), ("VCATNM", 1)])]


def _wallet_for_write(vDb, vUser: dict, iWalletId) -> dict:
    vW = vDb[sCOL_W].find_one({"IWALLETID": int(iWalletId or 0)})
    if not vW:
        raise TxnError(422, "Choose a wallet")
    if vW["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(403, "You can only use your own wallets")
    if vW["VSTATUS"] != "ACTIVE":
        raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    return vW


def _clean(vDb, vUser: dict, vIn: dict) -> tuple[dict, dict, dict]:
    sType = str(vIn.get("type") or "").upper()
    if sType not in ("INCOME", "EXPENSE"):
        raise TxnError(422, "Type must be INCOME or EXPENSE")
    vW = _wallet_for_write(vDb, vUser, vIn.get("walletId"))

    vCat = vDb[sCOL_C].find_one({"ICATID": int(vIn.get("categoryId") or 0), "BACTIVE": "Y"})
    if not vCat:
        raise TxnError(422, "Choose a category")
    if vCat["VCATTYPE"] == "DEBT":
        raise TxnError(422, "Installment categories are used by Installments & Bills only")
    if vCat["VCATTYPE"] != sType:
        raise TxnError(422, f"Category {vCat['VCATNM']} is not an {sType.lower()} category")

    try:
        dAmount = parse_amount(vIn.get("amount"), "Amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dAmount <= 0:
        raise TxnError(422, "Amount must be greater than 0")

    dDate = parse_date(vIn.get("date"))
    sPeriod = check_date(vDb, dDate, [vW])
    # Pengembalian (kategori income bertanda Pengembalian): catat kategori belanja yang diganti
    iRef = None
    if sType == "INCOME" and vCat.get("BREFUND") == "Y" and vIn.get("refCategoryId"):
        vRef = vDb[sCOL_C].find_one({"ICATID": int(vIn["refCategoryId"]), "VCATTYPE": "EXPENSE"})
        if not vRef:
            raise TxnError(422, "Choose the expense category that is being paid back")
        iRef = vRef["ICATID"]
    return {
        "DTRANSDT": wib_start(dDate), "VPERIODCD": sPeriod, "IWALLETID": vW["IWALLETID"],
        "ICATID": vCat["ICATID"], "VTRANSTYPE": sType, "MAMOUNT": to_d128(dAmount),
        "VNOTE": clean_note(vIn.get("note")),
        # One-off: tetap dihitung di Actual & cap periode ini, tapi tidak ikut rata-rata / usulan batas
        "BONEOFF": "Y" if sType == "EXPENSE" and vIn.get("oneOff") else None,
        "ICATREF": iRef,
        **_goal_link(vDb, vUser, vIn, sType),
    }, vW, vCat


def _goal_link(vDb, vUser: dict, vIn: dict, sType: str) -> dict:
    """Tautan ke pos / item goal (hanya expense). Kosong = tidak ditautkan."""
    if vIn.get("goalItemId") is None:
        return {}  # tidak dikirim: tautan lama (bila ada) tetap
    if sType != "EXPENSE" or not vIn.get("goalItemId"):
        return {"IGITEMID": None, "IGOALID": None}
    from services.goal.goal_items import check_link
    return check_link(vDb, vUser, vIn.get("goalItemId"))


def _warnings(vDb, vW: dict) -> list[str]:
    dBal = wallet_balances(vDb, [vW])[vW["IWALLETID"]]
    aOut = []
    if vW["VWALLETTYP"] == "CREDIT":
        from services.wallet.card_limit import blocked_by_card  # noqa: PLC0415
        dHeld = blocked_by_card(vDb, [vW["IWALLETID"]])[vW["IWALLETID"]]["Blocked"]
        if vW.get("MCREDITLIM") is not None and -dBal + dHeld > to_dec(vW["MCREDITLIM"]):
            aOut.append(f"{vW['VWALLETNM']} is over its credit limit")
    elif dBal < 0:
        aOut.append(f"{vW['VWALLETNM']} balance is now negative. Check the amount or record missing income.")
    else:
        dRes = reserved_by_wallet(vDb, [vW["IWALLETID"]])[vW["IWALLETID"]]
        if dRes > 0 and dBal < dRes:
            sRes = f"{out(dRes):,}".replace(",", ".")
            aOut.append(f"{vW['VWALLETNM']} now holds less than the Rp {sRes} kept for savings goals. "
                        "Withdraw from the goal (Spent) if this was paid from savings.")
    return aOut


def _own_manual(vDb, vUser: dict, iTransId: int) -> dict:
    vT = vDb[sCOL].find_one({"ITRANSID": iTransId})
    if not vT:
        raise TxnError(404, "Transaction not found")
    if vT["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(403, "You can only change your own transactions")
    if vT["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Transaction is already void")
    if vT.get("VSOURCE") != "MANUAL":
        sWhere = {"INSTALLMENT": "Installments & Bills", "INSTALLPAY": "Installments & Bills", "TRFFEE": "Transfers (void the transfer)",
                  "RECUR": "the recurring item", "SPLIT": "Split Bill",
                  "GOALSPEND": "Savings Goals (void the withdrawal)"}.get(vT.get("VSOURCE"), "its module")
        raise TxnError(409, f"This transaction is locked. Change it from {sWhere}.")
    return vT


def create(vDb, vUser: dict, vIn: dict, fnTxn=None) -> dict:
    """Expense boleh dibayar dari beberapa dompet (vIn['parts']): satu transaksi per dompet, disimpan bersamaan."""
    vFields, vW, vCat = _clean(vDb, vUser, vIn)
    aSrc = [(vW, to_dec(vFields["MAMOUNT"]))]
    if vFields["VTRANSTYPE"] == "EXPENSE":
        aSrc = ws.sources(vDb, vUser, vW, to_dec(vFields["MAMOUNT"]), vIn.get("parts"))
        ws.assert_savings_expense(vDb, vW, vCat, aSrc[0][1])
    elif vIn.get("parts"):
        raise TxnError(422, "Only an expense can be paid from several wallets")
    dNow = now_utc()
    aDocs = [dict(vFields, ITRANSID=next_seq(vDb, "SE_TXNTRANS"), IUSERID=vUser["IUSERID"], VSOURCE="MANUAL",
                  IWALLETID=w["IWALLETID"], MAMOUNT=to_d128(d),
                  ISCHEDID=None, ITRFID=None, IRECITID=None, ISPLITID=None, VSTATUS="ACTIVE", VVOIDRSN=None,
                  ICREATEDBY=vUser["IUSERID"], DCREATED=dNow, DUPDATED=dNow) for w, d in aSrc]
    if len(aDocs) == 1:
        vDb[sCOL].insert_one(aDocs[0])
    else:
        (fnTxn or (lambda f: f(None)))(lambda pSession: vDb[sCOL].insert_many(aDocs, session=pSession))
    write_audit(vDb, vUser["IUSERID"], f"TRANS_CREATED_{vFields['VTRANSTYPE']}", "TRANS", aDocs[0]["ITRANSID"],
                {"Amount": str(to_dec(vFields["MAMOUNT"])), "Category": vCat.get("VCATNM") if vCat else None,
                 "Wallets": [w["VWALLETNM"] for w, _ in aSrc], "Date": str(vFields.get("DTRANSDT"))[:10]})
    aWarn = [x for w, _ in aSrc for x in _warnings(vDb, w)]
    return {"TransId": aDocs[0]["ITRANSID"], "TransIds": [d["ITRANSID"] for d in aDocs], "Warnings": aWarn}


def update(vDb, vUser: dict, iTransId: int, vIn: dict) -> dict:
    vOld = _own_manual(vDb, vUser, iTransId)
    # Periode lama juga harus masih terbuka
    try:
        prd.assert_date_writable(vDb, wib_date(vOld["DTRANSDT"]))
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None
    vFields, vW, vCat = _clean(vDb, vUser, vIn)
    if vFields["VTRANSTYPE"] == "EXPENSE":
        # nominal lama di dompet yang sama dilepas dulu sebelum dicek
        bSame = vOld["IWALLETID"] == vW["IWALLETID"] and vOld["VTRANSTYPE"] == "EXPENSE"
        dRelease = to_dec(vOld["MAMOUNT"]) if bSame else dZERO
        ws.assert_enough(vDb, vW, to_dec(vFields["MAMOUNT"]), dRelease)
        ws.assert_savings_expense(vDb, vW, vCat, to_dec(vFields["MAMOUNT"]), dRelease)
    vDiff = {k: [str(vOld.get(k)), str(v)] for k, v in vFields.items()
             if (to_dec(vOld.get(k)) != to_dec(v) if k == "MAMOUNT" else vOld.get(k) != v)}
    if vDiff:
        vDb[sCOL].update_one({"ITRANSID": iTransId}, {"$set": dict(vFields, DUPDATED=now_utc())})
        write_audit(vDb, vUser["IUSERID"], "TRANS_UPDATED", "TRANS", iTransId, vDiff)
    return {"TransId": iTransId, "Warnings": _warnings(vDb, vW)}


def void(vDb, vUser: dict, iTransId: int, sReason: str) -> None:
    vT = _own_manual(vDb, vUser, iTransId)
    sReason = clean_reason(sReason)
    try:
        prd.assert_date_writable(vDb, wib_date(vT["DTRANSDT"]))
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None
    vDb[sCOL].update_one({"ITRANSID": iTransId}, {"$set": {
        "VSTATUS": "VOID", "VVOIDRSN": sReason, "IVOIDBY": vUser["IUSERID"], "DVOIDED": now_utc(),
        "DUPDATED": now_utc()}})
    write_audit(vDb, vUser["IUSERID"], "TRANS_VOID", "TRANS", iTransId,
                {"Amount": str(to_dec(vT["MAMOUNT"])), "Reason": sReason})


# Pilihan form (dompet, kategori sering dipakai, dompet terakhir, periode berjalan) ada di txn_options.py
form_options = txo.form_options


# dipindah ke transaction_list.py (file dipecah < 350 baris); diimpor balik agar pemanggil lama tetap jalan
from services.transaction.transaction_list import list_view  # noqa: E402,F401
