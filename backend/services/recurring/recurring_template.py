# =========================
# RECURRING - template transaksi berulang (BRD 6.11, MYFFAFIN_MSTRECURS)
# Jenis INCOME / EXPENSE / TRANSFER (SELF/PARTNER), mode FLAT / ADJUSTMENT, tanggal setiap bulan.
# Perubahan template berlaku mulai item periode berikutnya; item yang sudah ada tidak diubah.
# =========================
from datetime import date

from core.audit import write_audit
from core.money import MoneyError, out, parse_amount, to_d128
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services.transaction.txn_common import TxnError, clean_note, partner_of

sCOL_R = "MYFFAFIN_MSTRECURS"
sCOL_W = "MYFFAFIN_MSTWALLETS"
sCOL_C = "MYFFAFIN_MSTCATEGRS"


def _wallet(pDb, pWalletId, pOwnerId: int, sLabel: str) -> dict:
    vW = pDb[sCOL_W].find_one({"IWALLETID": int(pWalletId or 0)})
    if not vW or vW["IUSERID"] != pOwnerId:
        raise TxnError(422, f"Choose {sLabel}")
    if vW["VSTATUS"] != "ACTIVE":
        raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    return vW


def _clean(pDb, pUser: dict, pIn: dict) -> dict:
    sType = str(pIn.get("type") or "").upper()
    if sType not in ("INCOME", "EXPENSE", "TRANSFER"):
        raise TxnError(422, "Type must be INCOME, EXPENSE or TRANSFER")
    sMode = str(pIn.get("mode") or "FLAT").upper()
    if sMode not in ("FLAT", "ADJUSTMENT"):
        raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")
    try:
        dAmount = parse_amount(pIn.get("amount"), "Amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dAmount <= 0:
        raise TxnError(422, "Amount must be greater than 0")
    try:
        nDay = int(pIn.get("dayOfMonth") or 0)
    except (TypeError, ValueError):
        nDay = 0
    if not 1 <= nDay <= 31:
        raise TxnError(422, "Day of month must be 1-31")
    try:
        dStart = date.fromisoformat(str(pIn.get("startDate") or today_wib().isoformat()))
        dEnd = date.fromisoformat(str(pIn["endDate"])) if pIn.get("endDate") else None
    except ValueError:
        raise TxnError(422, "Start / end date is invalid") from None
    if dEnd and dEnd < dStart:
        raise TxnError(422, "End date must be after start date")
    try:
        nEvery = int(pIn.get("everyMonths") or 1)
    except (TypeError, ValueError):
        nEvery = 0
    if not 1 <= nEvery <= 12:
        raise TxnError(422, "Repeat every must be 1-12 months")

    vW = _wallet(pDb, pIn.get("walletId"), pUser["IUSERID"], "a wallet")
    vOut = {"VTRANSTYPE": sType, "VTRFTYPE": None, "ICATID": None, "IWALLETID": vW["IWALLETID"], "ITOWLT": None,
            "MAMOUNT": to_d128(dAmount), "VMODE": sMode, "IDAYOFMO": nDay, "DSTART": wib_start(dStart),
            "DEND": wib_start(dEnd) if dEnd else None, "VNOTE": clean_note(pIn.get("note")),
            "IEVERYM": nEvery}

    if sType == "TRANSFER":
        sTrf = str(pIn.get("trfType") or "").upper()
        if sTrf not in ("SELF", "PARTNER"):
            raise TxnError(422, "Transfer type must be SELF or PARTNER")
        if vW["VWALLETTYP"] == "CREDIT":
            raise TxnError(422, "A credit card cannot be the source of a transfer")
        vPartner = partner_of(pDb, pUser)
        iToOwner = pUser["IUSERID"] if sTrf == "SELF" else (vPartner or {}).get("IUSERID")
        vTo = _wallet(pDb, pIn.get("toWalletId"), iToOwner, "the destination wallet")
        if vTo["IWALLETID"] == vW["IWALLETID"]:
            raise TxnError(422, "Choose two different wallets")
        vOut.update({"VTRFTYPE": sTrf, "ITOWLT": vTo["IWALLETID"]})
    else:
        vCat = pDb[sCOL_C].find_one({"ICATID": int(pIn.get("categoryId") or 0), "BACTIVE": "Y"})
        if not vCat or vCat["VCATTYPE"] != sType:
            raise TxnError(422, f"Choose an {sType.lower()} category")
        if sType == "EXPENSE" and vW.get("BSAVINGS") == "Y" and vCat["VCATNM"] != "Bank Fee":
            raise TxnError(422, f"{vW['VWALLETNM']} is a savings wallet: a recurring expense can only be Bank Fee "
                                "(e.g. monthly admin fee)")
        vOut["ICATID"] = vCat["ICATID"]
    return vOut


def create_template(pDb, pUser: dict, pIn: dict) -> dict:
    vFields = _clean(pDb, pUser, pIn)
    dNow = now_utc()
    vDoc = dict(vFields, IRECURID=next_seq(pDb, "SE_MSTRECURS"), IUSERID=pUser["IUSERID"], BACTIVE="Y",
                DCREATED=dNow, DUPDATED=dNow)
    pDb[sCOL_R].insert_one(vDoc)
    write_audit(pDb, pUser["IUSERID"], "RECUR_CREATED", "RECUR", vDoc["IRECURID"],
                {"Type": vDoc["VTRANSTYPE"], "Amount": str(pIn.get("amount")), "Day": vDoc["IDAYOFMO"]})
    return {"RecurringId": vDoc["IRECURID"]}


def _own(pDb, pUser: dict, pRecurId: int) -> dict:
    vR = pDb[sCOL_R].find_one({"IRECURID": pRecurId})
    if not vR:
        raise TxnError(404, "Recurring item not found")
    if vR["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only change your own recurring items")
    return vR


def update_template(pDb, pUser: dict, pRecurId: int, pIn: dict) -> None:
    _own(pDb, pUser, pRecurId)
    vFields = _clean(pDb, pUser, pIn)
    pDb[sCOL_R].update_one({"IRECURID": pRecurId}, {"$set": dict(vFields, DUPDATED=now_utc())})
    write_audit(pDb, pUser["IUSERID"], "RECUR_UPDATED", "RECUR", pRecurId, {"Amount": str(pIn.get("amount"))})


def set_active(pDb, pUser: dict, pRecurId: int, pActive: bool) -> None:
    _own(pDb, pUser, pRecurId)
    pDb[sCOL_R].update_one({"IRECURID": pRecurId}, {"$set": {"BACTIVE": "Y" if pActive else "N",
                                                              "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "RECUR_ACTIVATED" if pActive else "RECUR_STOPPED", "RECUR", pRecurId)


def _is_ess(pCat: dict) -> bool:
    from services.settings.category_service import is_essential  # noqa: PLC0415
    return is_essential(pCat)


def every_months(pR: dict) -> int:
    return int(pR.get("IEVERYM") or 1)


def _first_due(pR: dict) -> date:
    """Pembayaran pertama = tanggal ke-IDAYOFMO pertama yang jatuh pada / setelah tanggal mulai."""
    import calendar  # noqa: PLC0415
    dS = wib_date(pR["DSTART"])
    nY, nM = dS.year, dS.month
    for _ in range(2):
        d = date(nY, nM, min(pR["IDAYOFMO"], calendar.monthrange(nY, nM)[1]))
        if d >= dS:
            return d
        nY, nM = (nY + 1, 1) if nM == 12 else (nY, nM + 1)
    return d


def is_due_month(pR: dict, pDue: date) -> bool:
    """Tiap N bulan dihitung dari bulan pembayaran pertama (lihat _first_due)."""
    dF = _first_due(pR)
    return ((pDue.year * 12 + pDue.month) - (dF.year * 12 + dF.month)) % every_months(pR) == 0


def next_due(pR: dict, pFrom: date) -> str | None:
    """Bulan jatuh tempo berikutnya (YYYY-MM) mulai dari pFrom; None bila sudah lewat tanggal selesai."""
    import calendar  # noqa: PLC0415
    dS = wib_date(pR["DSTART"])
    nY, nM = max((pFrom.year, pFrom.month), (dS.year, dS.month))
    for _ in range(24):
        dCand = date(nY, nM, min(pR["IDAYOFMO"], calendar.monthrange(nY, nM)[1]))
        if dCand >= max(pFrom, dS) and is_due_month(pR, dCand):
            if pR.get("DEND") and dCand > wib_date(pR["DEND"]):
                return None
            return dCand.isoformat()[:7]
        nY, nM = (nY + 1, 1) if nM == 12 else (nY, nM + 1)
    return None


def describe(pDb, pR: dict, pWallets: dict, pCats: dict) -> str:
    """Nama tampilan template: catatan, atau kategori, atau tujuan transfer."""
    if pR.get("VNOTE"):
        return pR["VNOTE"]
    if pR["VTRANSTYPE"] == "TRANSFER":
        return f"Transfer to {pWallets.get(pR['ITOWLT'], {}).get('VWALLETNM', '?')}"
    return pCats.get(pR.get("ICATID"), {}).get("VCATNM", "-")


def list_templates(pDb, pUser: dict) -> dict:
    vWallets = {v["IWALLETID"]: v for v in pDb[sCOL_W].find()}
    vCats = {v["ICATID"]: v for v in pDb[sCOL_C].find()}
    aOut = []
    for vR in pDb[sCOL_R].find({"IUSERID": pUser["IUSERID"]}).sort([("BACTIVE", -1), ("IDAYOFMO", 1)]):
        aOut.append({
            "RecurringId": vR["IRECURID"], "Name": describe(pDb, vR, vWallets, vCats), "Type": vR["VTRANSTYPE"],
            "TrfType": vR.get("VTRFTYPE"), "CategoryId": vR.get("ICATID"), "WalletId": vR["IWALLETID"],
            "Wallet": vWallets.get(vR["IWALLETID"], {}).get("VWALLETNM"), "ToWalletId": vR.get("ITOWLT"),
            "ToWallet": vWallets.get(vR.get("ITOWLT"), {}).get("VWALLETNM"), "Amount": out(vR["MAMOUNT"]),
            "Mode": vR["VMODE"], "DayOfMonth": vR["IDAYOFMO"], "StartDate": wib_date(vR["DSTART"]).isoformat(),
            "EndDate": wib_date(vR["DEND"]).isoformat() if vR.get("DEND") else None, "Note": vR.get("VNOTE"),
            "EveryMonths": every_months(vR), "NextDue": next_due(vR, today_wib()) if vR.get("BACTIVE") == "Y" else None,
            "Active": vR["BACTIVE"] == "Y",
        })
    vPartner = partner_of(pDb, pUser)
    return {
        "Templates": aOut,
        "Options": {
            "MyWallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Type": v["VWALLETTYP"],
                           "IsSavings": v.get("BSAVINGS") == "Y"}
                          for v in vWallets.values() if v["IUSERID"] == pUser["IUSERID"] and v["VSTATUS"] == "ACTIVE"],
            "PartnerWallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Type": v["VWALLETTYP"]}
                               for v in vWallets.values()
                               if vPartner and v["IUSERID"] == vPartner["IUSERID"] and v["VSTATUS"] == "ACTIVE"],
            "Categories": [{"CategoryId": v["ICATID"], "Name": v["VCATNM"], "Type": v["VCATTYPE"],
                            "Fixed": v.get("BFIXED") == "Y", "Essential": _is_ess(v)}
                           for v in vCats.values() if v["BACTIVE"] == "Y" and v["VCATTYPE"] in ("INCOME", "EXPENSE")],
            "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        },
    }
