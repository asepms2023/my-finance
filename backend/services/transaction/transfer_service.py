# =========================
# TRANSFERS (BRD 6.3, 6.13, AC-TRF-012)
# - SELF: antar-dompet sendiri (termasuk tarik tunai & bayar kartu kredit)
# - PARTNER: ke dompet pasangan
# - Biaya transfer (MFEE) -> Expense kategori "Bank Fee", VSOURCE = TRFFEE di dompet sumber
# - Dompet CREDIT tidak bisa menjadi sumber transfer
# - Void: pengirim, atau penerima untuk transfer PARTNER; wajib alasan; biaya ikut VOID
# - Transfer tidak diedit: Void lalu buat ulang (jejak audit tetap jelas)
# =========================
from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services.period import period_service as prd
from services.wallet import wallet_source as ws
from services.transaction.txn_common import (TxnError, check_date, clean_note, clean_reason, parse_date, partner_of,
                                 period_options, recording_starts)
from services.wallet.wallet_service import wallet_balances

sCOL = "MYFFAFIN_TXNTRANSFRS"
sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_W = "MYFFAFIN_MSTWALLETS"


def _bank_fee_category(vDb) -> int:
    vCat = vDb["MYFFAFIN_MSTCATEGRS"].find_one({"VCATNM": "Bank Fee", "VCATTYPE": "EXPENSE"})
    if not vCat:
        raise TxnError(500, "Category 'Bank Fee' not found. Run init_db.")
    return vCat["ICATID"]


def create(vDb, vUser: dict, vIn: dict, fnTxn) -> dict:
    sType = str(vIn.get("type") or "").upper()
    if sType not in ("SELF", "PARTNER", "SETTLE"):
        raise TxnError(422, "Type must be SELF, PARTNER or SETTLE")

    vFrom = vDb[sCOL_W].find_one({"IWALLETID": int(vIn.get("fromWalletId") or 0)})
    vTo = vDb[sCOL_W].find_one({"IWALLETID": int(vIn.get("toWalletId") or 0)})
    if not vFrom or not vTo:
        raise TxnError(422, "Choose both wallets")
    if vFrom["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(403, "You can only send from your own wallets")
    if vFrom["VWALLETTYP"] == "CREDIT":
        raise TxnError(422, "A credit card cannot be the source of a transfer")
    for vW in (vFrom, vTo):
        if vW["VSTATUS"] != "ACTIVE":
            raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    if vFrom["IWALLETID"] == vTo["IWALLETID"]:
        raise TxnError(422, "Choose two different wallets")

    vPartner = partner_of(vDb, vUser)
    if sType == "SELF" and vTo["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(422, "For a transfer to your partner, choose type PARTNER")
    if sType in ("PARTNER", "SETTLE") and (not vPartner or vTo["IUSERID"] != vPartner["IUSERID"]):
        raise TxnError(422, "Destination must be one of your partner's wallets")

    try:
        dAmount = parse_amount(vIn.get("amount"), "Amount")
        dFee = parse_amount(vIn.get("fee") or 0, "Fee")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dAmount <= 0:
        raise TxnError(422, "Amount must be greater than 0")

    dDate = parse_date(vIn.get("date"))
    sPeriod = check_date(vDb, dDate, [vFrom, vTo])
    # Saldo asal harus cukup (nominal + biaya untuk dompet utama); sisanya boleh dari dompet lain
    aSrc = ws.sources(vDb, vUser, vFrom, dAmount + dFee, vIn.get("parts"), pAllowCredit=False)
    if any(w["IWALLETID"] == vTo["IWALLETID"] for w, _ in aSrc):
        raise TxnError(422, "From and To wallet must be different")
    aSrc[0] = (aSrc[0][0], aSrc[0][1] - dFee)  # biaya transfer hanya di dompet utama
    if aSrc[0][1] <= 0:
        raise TxnError(422, f"{vFrom['VWALLETNM']} only covers the fee; lower the other wallets' amounts")
    sNote = clean_note(vIn.get("note"))
    dNow = now_utc()
    aDocs = []
    for k, (vW, dPart) in enumerate(aSrc):
        iId = next_seq(vDb, "SE_TXNTRANSFRS")
        aDocs.append({
            "ITRFID": iId, "DTRFDT": wib_start(dDate), "VPERIODCD": sPeriod, "IUSERID": vUser["IUSERID"],
            "IFROMWLT": vW["IWALLETID"], "ITOWLT": vTo["IWALLETID"], "ITOUSERID": vTo["IUSERID"],
            "VTRFTYPE": sType, "IRECITID": None, "MAMOUNT": to_d128(dPart),
            "MFEE": to_d128(dFee if k == 0 else dZERO),
            "VNOTE": sNote, "VSTATUS": "ACTIVE", "VVOIDRSN": None, "IVOIDBY": None, "DVOIDED": None,
            "DCREATED": dNow, "DUPDATED": dNow,
        })
    iTrfId = aDocs[0]["ITRFID"]
    vDoc = aDocs[0]
    iFeeTransId = next_seq(vDb, "SE_TXNTRANS") if dFee > 0 else None
    iFeeCat = _bank_fee_category(vDb) if dFee > 0 else None

    def work(vSession):
        vDb[sCOL].insert_many(aDocs, session=vSession)
        if iFeeTransId:
            vDb[sCOL_T].insert_one({
                "ITRANSID": iFeeTransId, "DTRANSDT": vDoc["DTRFDT"], "VPERIODCD": sPeriod,
                "IUSERID": vUser["IUSERID"], "IWALLETID": vFrom["IWALLETID"], "ICATID": iFeeCat,
                "VTRANSTYPE": "EXPENSE", "MAMOUNT": to_d128(dFee), "VNOTE": f"Transfer fee #{iTrfId}",
                "VSOURCE": "TRFFEE", "ISCHEDID": None, "ITRFID": iTrfId, "IRECITID": None, "ISPLITID": None,
                "VSTATUS": "ACTIVE", "VVOIDRSN": None, "ICREATEDBY": vUser["IUSERID"],
                "DCREATED": dNow, "DUPDATED": dNow,
            }, session=vSession)

    fnTxn(work)
    if sType != "PARTNER":
        write_audit(vDb, vUser["IUSERID"], f"TRANSFER_{sType}", "TRANSFER", iTrfId,
                    {"Amount": str(dAmount), "Fee": str(dFee), "From": [w["VWALLETNM"] for w, _ in aSrc],
                     "To": vTo["VWALLETNM"]})
    if sType == "PARTNER":
        write_audit(vDb, vUser["IUSERID"], "TRANSFER_PARTNER", "TRANSFER", iTrfId,
                    {"Amount": str(dAmount), "Fee": str(dFee), "To": vTo["IUSERID"],
                     "Parts": [[w["IWALLETID"], str(d)] for w, d in aSrc]})
        try:
            from services.notify.notify_store import emit
            emit(vDb, vTo["IUSERID"], "PARTNER", "TRF_IN",
                 {"Who": vUser.get("VDISPNAME") or vUser["VUSERNAME"], "MAmt": str(dAmount), "Wallet": vTo["VWALLETNM"],
                  "DDate": dDate.isoformat()}, "/transfers", [f"TRF:{iTrfId}:U{vTo['IUSERID']}"])
        except Exception:  # noqa: BLE001 - notifikasi tidak boleh menggagalkan transfer
            pass

    aWarn = []
    dBal = wallet_balances(vDb, [vFrom])[vFrom["IWALLETID"]]
    if dBal < 0:
        aWarn.append(f"{vFrom['VWALLETNM']} balance is now negative. Check the amount.")
    if vTo["VWALLETTYP"] == "CREDIT" and wallet_balances(vDb, [vTo])[vTo["IWALLETID"]] > 0:
        aWarn.append(f"You paid more than the {vTo['VWALLETNM']} bill; the card now has a positive balance.")
    return {"TransferId": iTrfId, "TransferIds": [d["ITRFID"] for d in aDocs], "Warnings": aWarn}


def void(vDb, vUser: dict, iTrfId: int, sReason: str, fnTxn) -> None:
    vT = vDb[sCOL].find_one({"ITRFID": iTrfId})
    if not vT:
        raise TxnError(404, "Transfer not found")
    bSender = vT["IUSERID"] == vUser["IUSERID"]
    bReceiver = vT["VTRFTYPE"] == "PARTNER" and vT["ITOUSERID"] == vUser["IUSERID"]
    if not (bSender or bReceiver):
        raise TxnError(403, "You can only void your own transfers or partner transfers you received")
    if vT["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Transfer is already void")
    if vT["VTRFTYPE"] == "SETTLE" and not bSender:
        raise TxnError(403, "Only the sender can void a settlement")
    sReason = clean_reason(sReason)
    try:
        prd.assert_date_writable(vDb, wib_date(vT["DTRFDT"]))
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    dNow = now_utc()

    def work(vSession):
        vDb[sCOL].update_one({"ITRFID": iTrfId}, {"$set": {
            "VSTATUS": "VOID", "VVOIDRSN": sReason, "IVOIDBY": vUser["IUSERID"], "DVOIDED": dNow,
            "DUPDATED": dNow}}, session=vSession)
        vDb[sCOL_T].update_many({"ITRFID": iTrfId, "VSOURCE": "TRFFEE", "VSTATUS": "ACTIVE"}, {"$set": {
            "VSTATUS": "VOID", "VVOIDRSN": f"Transfer #{iTrfId} void: {sReason}", "IVOIDBY": vUser["IUSERID"],
            "DVOIDED": dNow, "DUPDATED": dNow}}, session=vSession)

    fnTxn(work)
    write_audit(vDb, vUser["IUSERID"], "TRANSFER_VOID", "TRANSFER", iTrfId,
                {"Amount": str(to_dec(vT["MAMOUNT"])), "Reason": sReason, "By": "sender" if bSender else "receiver"})


def list_view(vDb, vUser: dict, sPeriod: str | None, bIncludeVoid: bool) -> dict:
    aPeriods = period_options(vDb)
    if not sPeriod:
        sPeriod = next((v["Code"] for v in aPeriods if v["IsCurrent"]), aPeriods[0]["Code"] if aPeriods else None)
    iMe = vUser["IUSERID"]
    vPartner = partner_of(vDb, vUser)

    # Transfer saya + transfer pasangan (read-only); transfer PARTNER dari pasangan ke saya bisa saya void
    vFilter = {"VPERIODCD": sPeriod}
    if not bIncludeVoid:
        vFilter["VSTATUS"] = "ACTIVE"
    vWallets = {v["IWALLETID"]: v for v in vDb[sCOL_W].find()}
    vNames = {v["IUSERID"]: v.get("VDISPNAME") or v["VUSERNAME"] for v in vDb["MYFFAFIN_MSTUSERS"].find()}

    aItems = []
    dSentPartner = dRecvPartner = dZERO
    for v in vDb[sCOL].find(vFilter).sort([("DTRFDT", -1), ("ITRFID", -1)]):
        bSender = v["IUSERID"] == iMe
        bReceiver = v["VTRFTYPE"] in ("PARTNER", "SETTLE") and v["ITOUSERID"] == iMe
        if v["VSTATUS"] == "ACTIVE" and v["VTRFTYPE"] == "PARTNER":
            if bSender:
                dSentPartner += to_dec(v["MAMOUNT"])
            elif bReceiver:
                dRecvPartner += to_dec(v["MAMOUNT"])
        aItems.append({
            "TransferId": v["ITRFID"], "Date": wib_date(v["DTRFDT"]).isoformat(), "Type": v["VTRFTYPE"],
            "Amount": out(v["MAMOUNT"]), "Fee": out(v.get("MFEE")),
            "From": vWallets.get(v["IFROMWLT"], {}).get("VWALLETNM"),
            "To": vWallets.get(v["ITOWLT"], {}).get("VWALLETNM"),
            "Sender": vNames.get(v["IUSERID"]), "Receiver": vNames.get(v["ITOUSERID"]),
            "Direction": "OUT" if bSender else ("IN" if bReceiver else "OTHER"),
            "Note": v.get("VNOTE"), "Status": v["VSTATUS"], "VoidReason": v.get("VVOIDRSN"),
            "CanVoid": v["VSTATUS"] == "ACTIVE" and (bSender or (bReceiver and v["VTRFTYPE"] == "PARTNER")),
        })

    aMine = list(vDb[sCOL_W].find({"IUSERID": iMe, "VSTATUS": "ACTIVE"}).sort("VWALLETNM", 1))
    vBal = wallet_balances(vDb, aMine)
    aPartnerW = list(vDb[sCOL_W].find({"IUSERID": vPartner["IUSERID"], "VSTATUS": "ACTIVE"}).sort("VWALLETNM", 1)) \
        if vPartner else []

    bWritable = False
    vPeriodDoc = vDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": sPeriod}) if sPeriod else None
    if vPeriodDoc:
        try:
            prd.assert_date_writable(vDb, wib_date(vPeriodDoc["DEND"]))
            bWritable = True
        except prd.PeriodError:
            pass

    return {
        "Period": sPeriod, "Periods": aPeriods,
        "PeriodInfo": {"Start": wib_date(vPeriodDoc["DSTART"]).isoformat(), "End": wib_date(vPeriodDoc["DEND"]).isoformat(),
                       "Label": vPeriodDoc["VLABEL"], "Status": vPeriodDoc["VSTATUS"]} if vPeriodDoc else None,
        "PartnerName": vNames.get(vPartner["IUSERID"]) if vPartner else None,
        "Summary": {"SentToPartner": out(dSentPartner), "ReceivedFromPartner": out(dRecvPartner),
                    "PartnerNet": out(dRecvPartner - dSentPartner)},
        "Items": aItems,
        "GoLive": wib_date(prd.get_global_config(vDb)["DGOLIVE"]).isoformat()
        if prd.get_global_config(vDb).get("DGOLIVE") else None,
        "StartsOn": recording_starts(vDb),
        "CanAdd": bWritable and not recording_starts(vDb)
        and bool(vPeriodDoc and wib_date(vPeriodDoc["DSTART"]) <= today_wib()),
        "MyWallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Type": v["VWALLETTYP"],
                       "Balance": out(vBal[v["IWALLETID"]])} for v in aMine],
        "PartnerWallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Type": v["VWALLETTYP"]}
                           for v in aPartnerW],
    }


# =========================
# BARIS TRANSFER PASANGAN UNTUK HALAMAN INCOME & EXPENSE
# Ditampilkan agar uang keluar/masuk antar pasangan terlihat, tetapi BUKAN income/expense
# (Partner Net, Bab 4.2) supaya pengeluaran berdua tidak terhitung dua kali.
# =========================
def partner_rows(pDb, pOwnerId: int, pPeriod: str, pIncludeVoid: bool, pOwnerWallets: dict | None = None,
                 pNames: dict | None = None) -> tuple[list[dict], dict]:
    """Baris transfer PARTNER & SETTLE milik user + jumlahnya (Sent, Received, SettledIn)."""
    vFilter = {"VPERIODCD": pPeriod, "VTRFTYPE": {"$in": ["PARTNER", "SETTLE"]},
               "$or": [{"IUSERID": pOwnerId}, {"ITOUSERID": pOwnerId}]}
    if not pIncludeVoid:
        vFilter["VSTATUS"] = "ACTIVE"
    vSum = {"Sent": dZERO, "Received": dZERO, "SettledIn": dZERO, "SettledOut": dZERO}
    aDocs = list(pDb[sCOL].find(vFilter))
    if not aDocs:
        return [], vSum
    # Nama & dompet pemilik bisa dikirim dari pemanggil (sudah dibaca) agar tidak query ulang
    vNames = pNames or {v["IUSERID"]: v.get("VDISPNAME") or v["VUSERNAME"] for v in pDb["MYFFAFIN_MSTUSERS"].find()}
    vWallets = ({k: v["VWALLETNM"] for k, v in pOwnerWallets.items()} if pOwnerWallets is not None
                else {v["IWALLETID"]: v["VWALLETNM"] for v in pDb["MYFFAFIN_MSTWALLETS"].find()})
    aOut = []
    for v in aDocs:
        bOut = v["IUSERID"] == pOwnerId
        bSettle = v["VTRFTYPE"] == "SETTLE"
        dAmt = to_dec(v["MAMOUNT"])
        if v["VSTATUS"] == "ACTIVE":
            sKey = ("SettledOut" if bOut else "SettledIn") if bSettle else ("Sent" if bOut else "Received")
            vSum[sKey] += dAmt
        sWho = vNames.get(v["ITOUSERID"] if bOut else v["IUSERID"])
        if bSettle:
            sTitle = f"Split bill paid back to {sWho}" if bOut else f"Split bill paid back by {sWho}"
        else:
            sTitle = f"Transfer to {sWho}" if bOut else f"Transfer from {sWho}"
        aOut.append({
            "TransId": f"TRF-{v['ITRFID']}", "Date": wib_date(v["DTRFDT"]).isoformat(),
            "Type": "TRANSFER_OUT" if bOut else "TRANSFER_IN", "Amount": out(dAmt),
            "Wallet": vWallets.get(v["IFROMWLT"] if bOut else v["ITOWLT"]), "Category": sTitle,
            "Note": v.get("VNOTE"), "Source": "SETTLE" if bSettle else "PARTNERTRF", "Status": v["VSTATUS"],
            "VoidReason": v.get("VVOIDRSN"), "CanEdit": False,
            "Link": {"Path": f"/transfers?period={pPeriod}&focus=trf-{v['ITRFID']}", "Label": "Open transfer"},
        })
    return aOut, vSum
