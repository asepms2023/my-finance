# =========================
# INCOME & EXPENSE (BRD 6.3, 4.3)
# - Hanya transaksi milik sendiri yang bisa dibuat/diubah/di-void; transaksi pasangan read-only
# - VSOURCE MANUAL saja yang bisa diubah di sini (INSTALLMENT/TRFFEE/RECUR/SPLIT dikelola modulnya)
# - Kategori DEBT tidak boleh dipakai expense manual
# =========================
from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services.transaction.txn_common import (TxnError, check_date, clean_note, clean_reason, parse_date, partner_of,
                                 period_options, recording_starts)
from services.period import period_service as prd
from services.transaction import transfer_service as trf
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


# =========================
# DAFTAR
# =========================
def list_view(vDb, vUser: dict, sOwner: str, sPeriod: str | None, sType: str | None,
              bIncludeVoid: bool) -> dict:
    aPeriods = period_options(vDb)
    if not sPeriod:
        sPeriod = next((v["Code"] for v in aPeriods if v["IsCurrent"]), aPeriods[0]["Code"] if aPeriods else None)
    vPartner = partner_of(vDb, vUser)
    iOwner = vPartner["IUSERID"] if sOwner == "partner" and vPartner else vUser["IUSERID"]
    bMine = iOwner == vUser["IUSERID"]

    vFilter = {"IUSERID": iOwner, "VPERIODCD": sPeriod}
    if not bIncludeVoid:
        vFilter["VSTATUS"] = "ACTIVE"
    if sType in ("INCOME", "EXPENSE"):
        vFilter["VTRANSTYPE"] = sType
    elif sType == "SPLIT":  # semua transaksi dari split bill (porsi sendiri & talangan)
        vFilter["VSOURCE"] = "SPLIT"

    vWallets = {v["IWALLETID"]: v for v in vDb[sCOL_W].find({"IUSERID": iOwner})}
    vCats = {v["ICATID"]: v for v in vDb[sCOL_C].find()}
    aDocs = [] if sType == "TRANSFER" else list(vDb[sCOL].find(vFilter).sort([("DTRANSDT", -1), ("ITRANSID", -1)]))

    # Expense cicilan tidak memakai dompet (BRD 4.3); tampilkan status pembayarannya
    aSchedIds = [v["ISCHEDID"] for v in aDocs if v.get("VSOURCE") in ("INSTALLMENT", "INSTALLPAY") and v.get("ISCHEDID")]
    vPaid, vScheds = {}, {}
    if aSchedIds:
        for p in vDb["MYFFAFIN_TXNPAYMENTS"].find({"ISCHEDID": {"$in": aSchedIds}, "VSTATUS": "VALID"}):
            vPaid.setdefault(p["ISCHEDID"], []).append(p)
        vScheds = {v["ISCHEDID"]: v for v in vDb["MYFFAFIN_TXNSCHEDS"].find({"ISCHEDID": {"$in": aSchedIds}})}

    def pay_label(v: dict) -> str:
        if v.get("VSOURCE") == "INSTALLPAY":  # bagian yang dibayar lebih awal: 1 pembayaran
            p = next((x for x in vPaid.get(v.get("ISCHEDID"), []) if x["IPAYID"] == v.get("IPAYID")), None)
            return f"Paid from {vWallets.get(p['IWALLETID'], {}).get('VWALLETNM', '?')}" if p else "Paid"
        aP = [x for x in vPaid.get(v.get("ISCHEDID"), []) if x.get("BEARLY") != "Y"]
        if not aP:
            return "Not paid yet"
        sW = ", ".join(sorted({vWallets.get(p["IWALLETID"], {}).get("VWALLETNM", "?") for p in aP}))
        vS = vScheds.get(v["ISCHEDID"], {})
        if vS.get("VPAYSTAT") == "PAID":
            return f"Paid from {sW}"
        dSum = sum((to_dec(p["MPAYAMT"]) for p in aP), dZERO)
        sRp = f"{out(dSum):,}".replace(",", ".")
        return f"Partly paid (Rp {sRp} from {sW})"

    # Tautan ke modul asal transaksi yang terkunci
    def lookup(sColl: str, sKey: str, sVal: str) -> dict:
        aIds = [v[sKey] for v in aDocs if v.get(sKey)]
        if not aIds:  # tidak ada transaksi dari modul itu: lewati query
            return {}
        return {x[sKey]: x[sVal] for x in vDb[sColl].find({sKey: {"$in": aIds}}, {sKey: 1, sVal: 1})}

    vTrf = lookup("MYFFAFIN_TXNTRANSFRS", "ITRFID", "VPERIODCD")
    vGoalOf = lookup("MYFFAFIN_TXNGOALTRXS", "IGLTRXID", "IGOALID")
    vRecOf = lookup("MYFFAFIN_TXNRECURS", "IRECITID", "IRECURID")
    vSplitBy = lookup("MYFFAFIN_TXNSPLITS", "ISPLITID", "ICREATORID")
    vNameOf = {u["IUSERID"]: u.get("VDISPNAME") or u["VUSERNAME"] for u in (vUser, vPartner) if u}

    def link(v: dict) -> dict | None:
        sSrc = v.get("VSOURCE")
        if sSrc in ("INSTALLMENT", "INSTALLPAY") and v.get("ISCHEDID") in vScheds:
            vS = vScheds[v["ISCHEDID"]]
            return {"Path": f"/installments?period={vS['VPERIODCD']}&focus=sched-{vS['ISCHEDID']}", "Label": "Open bill"}
        if sSrc == "TRFFEE" and v.get("ITRFID") in vTrf:
            return {"Path": f"/transfers?period={vTrf[v['ITRFID']]}&focus=trf-{v['ITRFID']}", "Label": "Open transfer"}
        if sSrc == "GOALSPEND" and v.get("IGLTRXID") in vGoalOf:
            return {"Path": f"/savings?focus=goal-{vGoalOf[v['IGLTRXID']]}", "Label": "Open goal"}
        if sSrc == "SPLIT" and v.get("ISPLITID"):
            return {"Path": f"/transactions?splits=1&focus=split-{v['ISPLITID']}", "Label": "Open split bill"}
        if sSrc == "RECUR" and v.get("IRECITID") in vRecOf:
            return {"Path": f"/transactions?recurring=1&focus=recur-{vRecOf[v['IRECITID']]}", "Label": "Open recurring"}
        return None

    # Transaksi yang tertaut ke pos / item goal: tautan balik ke detail goal (item tersorot)
    aGids = list({v["IGOALID"] for v in aDocs if v.get("IGITEMID") and v.get("IGOALID")})
    vGoalNm, vGItems = {}, {}
    if aGids:
        vGoalNm = {g["IGOALID"]: g["VGOALNM"] for g in vDb["MYFFAFIN_MSTGOALS"].find({"IGOALID": {"$in": aGids}}, {"IGOALID": 1, "VGOALNM": 1})}
        vGItems = {n["IITEMID"]: n for n in vDb["MYFFAFIN_MSTGOALITEMS"].find(
            {"IGOALID": {"$in": aGids}}, {"IITEMID": 1, "IPARENTID": 1, "VITEMNM": 1})}

    def goal_link(v: dict) -> dict | None:
        iItem = v.get("IGITEMID")
        if not iItem or iItem not in vGItems:
            return None
        aPath, n = [], vGItems[iItem]
        while n:
            aPath.insert(0, n["VITEMNM"])
            n = vGItems.get(n.get("IPARENTID"))
        return {"Path": f"/savings/{v['IGOALID']}?focus=item-{iItem}",
                "Label": " › ".join([vGoalNm.get(v["IGOALID"], "Goal")] + aPath)}

    aItems = []
    for v in aDocs:
        aItems.append({
            "TransId": v["ITRANSID"], "Date": wib_date(v["DTRANSDT"]).isoformat(), "Type": v["VTRANSTYPE"],
            "Amount": out(v["MAMOUNT"]), "WalletId": v.get("IWALLETID"),
            "Wallet": vWallets[v["IWALLETID"]]["VWALLETNM"] if v.get("IWALLETID") in vWallets
            else (pay_label(v) if v.get("VSOURCE") in ("INSTALLMENT", "INSTALLPAY")
                  else (f"Paid by {vNameOf.get(vSplitBy.get(v.get('ISPLITID')), 'partner')}"
                        if v.get("VSOURCE") == "SPLIT" else None)),
            "CategoryId": v.get("ICATID"),
            "Category": (f"Paid for {vNameOf.get(vPartner['IUSERID']) if vPartner else 'partner'}"
                         if v["VTRANSTYPE"] == "ADVANCE"
                         else (vCats[v["ICATID"]]["VCATNM"] if v.get("ICATID") in vCats else None)),
            "Note": v.get("VNOTE"), "Source": v.get("VSOURCE"), "Status": v["VSTATUS"],
            "OneOff": v.get("BONEOFF") == "Y", "RefCategoryId": v.get("ICATREF"), "GoalItemId": v.get("IGITEMID"), "GoalId": v.get("IGOALID"),
            "VoidReason": v.get("VVOIDRSN"),
            "CanEdit": bMine and v.get("VSOURCE") == "MANUAL" and v["VSTATUS"] == "ACTIVE",
            "Link": link(v),
            "GoalLink": goal_link(v),
        })

    # Transfer dengan pasangan: tampil di daftar, tidak dihitung sebagai income/expense
    aTrf, vTrfSum = trf.partner_rows(vDb, iOwner, sPeriod, bIncludeVoid, vWallets,
                                                 {u["IUSERID"]: u.get("VDISPNAME") or u["VUSERNAME"]
                                                  for u in (vUser, vPartner) if u}) if sPeriod else ([], {})
    dSent, dRecv = vTrfSum.get("Sent", dZERO), vTrfSum.get("Received", dZERO)
    dSettleIn = vTrfSum.get("SettledIn", dZERO)
    dSettleOut = vTrfSum.get("SettledOut", dZERO)  # saya melunasi split bill ke pasangan: uang keluar
    if sType in (None, "", "TRANSFER", "SPLIT"):
        if sType == "TRANSFER":
            aTrf = [v for v in aTrf if v["Source"] == "PARTNERTRF"]
        elif sType == "SPLIT":
            aTrf = [v for v in aTrf if v["Source"] == "SETTLE"]  # pelunasan split bill
        aItems = sorted(aItems + aTrf, key=lambda x: x["Date"], reverse=True)

    # Ringkasan periode (aktif saja): Income, Routine Expense, Debt Expense
    dIncome = dRoutine = dDebt = dSavings = dAdvance = dByPartner = dRefund = dZERO
    from services.budget.plan_metrics import refund_ids  # hindari import melingkar
    vRefundCats = refund_ids(vDb)
    for v in vDb[sCOL].find({"IUSERID": iOwner, "VPERIODCD": sPeriod, "VSTATUS": "ACTIVE"}):
        dAmt = to_dec(v["MAMOUNT"])
        if v["VTRANSTYPE"] == "INCOME" and v.get("ICATID") in vRefundCats:
            dRefund += dAmt  # pengembalian: mengurangi belanja, bukan pemasukan
            dRoutine -= dAmt
        elif v["VTRANSTYPE"] == "INCOME":
            dIncome += dAmt
        elif v["VTRANSTYPE"] == "EXPENSE":
            if v.get("VSOURCE") in ("INSTALLMENT", "INSTALLPAY"):
                dDebt += dAmt
            elif v.get("VSOURCE") == "GOALSPEND":
                dSavings += dAmt  # dibelanjakan dari tabungan: tidak memotong Expense Cap
            else:
                dRoutine += dAmt
                if v.get("VSOURCE") == "SPLIT" and not v.get("IWALLETID"):
                    dByPartner += dAmt  # bagian saya yang dibayar pasangan dulu: belanja, tapi belum keluar dompet
        elif v["VTRANSTYPE"] == "ADVANCE":
            dAdvance += dAmt  # talangan split bill untuk pasangan: uang keluar, bukan expense

    vPeriodDoc = vDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": sPeriod}) if sPeriod else None
    bWritable = False
    if bMine and vPeriodDoc:
        try:
            prd.assert_date_writable(vDb, wib_date(vPeriodDoc["DEND"]))
            bWritable = True
        except prd.PeriodError:
            bWritable = False

    return {
        "Owner": "me" if bMine else "partner",
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "Period": sPeriod,
        "PeriodInfo": {"Start": wib_date(vPeriodDoc["DSTART"]).isoformat(), "End": wib_date(vPeriodDoc["DEND"]).isoformat(),
                       "Status": vPeriodDoc["VSTATUS"], "Label": vPeriodDoc["VLABEL"]} if vPeriodDoc else None,
        "Periods": aPeriods,
        "Summary": {"Income": out(dIncome), "Refund": out(dRefund), "RoutineExpense": out(dRoutine), "DebtExpense": out(dDebt),
                    "FromSavings": out(dSavings), "TotalExpense": out(dRoutine + dDebt + dSavings), "Net": out(dIncome - dRoutine - dDebt - dSavings),
                    # Tampilan personal: kiriman ke pasangan = uang keluar, terimaan = uang masuk
                    # Talangan split bill keluar, pelunasannya masuk kembali
                    "SentToPartner": out(dSent), "ReceivedFromPartner": out(dRecv),
                    # Money in / out / Left over = uang yang benar-benar masuk / keluar dompet (arus kas).
                    # Split bill: talangan & pelunasan ikut dihitung; bagian saya yang dibayar pasangan dulu belum
                    # keluar dompet (keluar saat saya melunasinya).
                    "PaidForPartner": out(dAdvance), "PaidBack": out(dSettleIn), "PaidBackOut": out(dSettleOut),
                    "RoutineFromWallets": out(dRoutine - dByPartner), "SharePaidByPartner": out(dByPartner),
                    "MoneyIn": out(dIncome + dRecv + dSettleIn),
                    "MoneyOut": out(dRoutine - dByPartner + dDebt + dSavings + dSent + dAdvance + dSettleOut),
                    "AfterTransfers": out(dIncome + dRecv + dSettleIn - (dRoutine - dByPartner) - dDebt - dSavings
                                          - dSent - dAdvance - dSettleOut),
                    # Selisih Left over dengan "net" Overview (penghasilan − pengeluaran): hanya karena split bill
                    "SplitNet": out(dSettleIn - dSettleOut - dAdvance + dByPartner)},
        "Items": aItems,
        "StartsOn": recording_starts(vDb),
        "CanAdd": bWritable and not recording_starts(vDb)
        and bool(vPeriodDoc and wib_date(vPeriodDoc["DSTART"]) <= today_wib()),
    }


# Pilihan form (dompet, kategori sering dipakai, dompet terakhir, periode berjalan) ada di txn_options.py
form_options = txo.form_options
