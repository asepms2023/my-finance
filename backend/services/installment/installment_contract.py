# =========================
# INSTALLMENTS - kontrak: buat, ubah, hapus, pelunasan dipercepat, jadwal (PROCMYFFAFINGENSCHED)
# =========================
from datetime import date

from core.audit import write_audit
from core.money import MoneyError, dZERO, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_start
from services.period import period_service as prd
from services.transaction.txn_common import TxnError, clean_note, clean_reason
from services.installment.installment_common import (
    _add_month,
    _golive,
    _period_for_due,
    _refresh_contract_status,
    _schedule_dates,
    aLIAB,
    due_date,
    nMAX_TENOR,
    sCOL_I,
    sCOL_S,
)


# =========================
# KONTRAK: VALIDASI & PEMBUATAN JADWAL (PROCMYFFAFINGENSCHED)
# =========================
def _card(pDb, pUser: dict, pIn: dict, sLiab: str):
    """Cicilan kartu kredit wajib menyebut dompet kartunya (supaya sisa limit kartu ikut berkurang)."""
    if sLiab != "CREDITCARD":
        return None
    try:
        iCard = int(pIn.get("cardWalletId") or 0)
    except (TypeError, ValueError):
        iCard = 0
    if not iCard:
        raise TxnError(422, "Choose the credit card this installment uses")
    if not pDb["MYFFAFIN_MSTWALLETS"].find_one({"IWALLETID": iCard, "IUSERID": pUser["IUSERID"],
                                                "VWALLETTYP": "CREDIT", "VSTATUS": "ACTIVE"}, {"_id": 1}):
        raise TxnError(422, "Choose one of your active credit cards")
    return iCard


def _clean_contract(pDb, pIn: dict, pUser: dict | None = None) -> dict:
    sProvider = " ".join(str(pIn.get("provider") or "").split())
    if not 1 <= len(sProvider) <= 50:
        raise TxnError(422, "Provider / name must be 1-50 characters")
    sLiab = str(pIn.get("liabType") or "").upper()
    if sLiab not in aLIAB:
        raise TxnError(422, "Type must be PAYLATER, CREDITCARD, LOAN or OTHER")
    sMode = str(pIn.get("defaultMode") or "FLAT").upper()
    if sMode not in ("FLAT", "ADJUSTMENT"):
        raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")
    try:
        dBase = parse_amount(pIn.get("baseAmount"), "Monthly installment")
        dPrincipal = parse_amount(pIn["principal"], "Total loan") if pIn.get("principal") not in (None, "", "0", 0) \
            else None
        dHistPaid = parse_amount(pIn["histPaidAmount"], "Total already paid") \
            if pIn.get("histPaidAmount") not in (None, "", "0", 0) else None
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dBase <= 0:
        raise TxnError(422, "Monthly installment must be greater than 0")
    try:
        nTenor = int(pIn.get("tenor") or 0)
        nDueDay = int(pIn.get("dueDay") or 0)
    except (TypeError, ValueError):
        raise TxnError(422, "Tenor and due day must be numbers") from None
    if not 1 <= nTenor <= nMAX_TENOR:
        raise TxnError(422, f"Tenor must be 1-{nMAX_TENOR} months")
    if not 1 <= nDueDay <= 31:
        raise TxnError(422, "Due day must be 1-31")
    sFirst = str(pIn.get("firstDueMonth") or "")
    try:
        nY, nM = int(sFirst[:4]), int(sFirst[5:7])
        date(nY, nM, 1)
    except (ValueError, IndexError):
        raise TxnError(422, "First due month is invalid (YYYY-MM)") from None

    vCat = pDb["MYFFAFIN_MSTCATEGRS"].find_one({"VCATTYPE": "DEBT", "BACTIVE": "Y",
                                                **({"ICATID": int(pIn["categoryId"])} if pIn.get("categoryId") else {})})
    if not vCat:
        raise TxnError(422, "Choose an installment (DEBT) category")

    dFirstDue = due_date(nY, nM, nDueDay)
    nLY, nLM = _add_month(nY, nM, nTenor - 1)
    return {
        "VPROVIDER": sProvider, "VLIABTYPE": sLiab, "ICATID": vCat["ICATID"], "MBASEAMT": to_d128(dBase),
        "VDEFMODE": sMode, "IDUEDAY": nDueDay, "DSTART": wib_start(dFirstDue),
        "DEND": wib_start(due_date(nLY, nLM, nDueDay)), "ITENOR": nTenor,
        "MPRINCIPAL": to_d128(dPrincipal) if dPrincipal is not None else None,
        "MHISTPAID": to_d128(dHistPaid) if dHistPaid is not None else None,
        "VNOTE": clean_note(pIn.get("note")),
        "ICARDWID": _card(pDb, pUser, pIn, sLiab) if pUser else None,
        "_first": (nY, nM), "_histPaidRaw": pIn.get("histPaidCount"),
    }


def _build_schedules(pDb, pUser: dict, pInstlId: int, pC: dict, pDates: list[date], pHistPaid: int,
                     pGoLive: date | None) -> list[dict]:
    sGoLiveCode = prd.ensure_period(pDb, pGoLive)["VPERIODCD"] if pGoLive else None
    aOut = []
    for i, dDue in enumerate(pDates, start=1):
        bBefore = bool(pGoLive and dDue < pGoLive)
        bHist = bBefore and i <= pHistPaid
        sPeriod = _period_for_due(pDb, dDue, pGoLive)
        if bBefore and not bHist:
            sPeriod = sGoLiveCode  # belum dibayar sebelum go-live -> Overdue di periode go-live
        aOut.append({
            "ISCHEDID": next_seq(pDb, "SE_TXNSCHEDS"), "IINSTLID": pInstlId, "IUSERID": pUser["IUSERID"],
            "ISEQNO": i, "VPERIODCD": sPeriod, "DDUEDATE": wib_start(dDue),
            "DRECOGDT": wib_start(dDue),
            "BEARLYPAY": "N", "VMODE": pC["VDEFMODE"],
            "MBASEAMT": pC["MBASEAMT"],
            "MACTUALAMT": pC["MBASEAMT"] if bHist else None, "MCONFAMT": pC["MBASEAMT"] if bHist else None,
            "MDIFFAMT": to_d128(dZERO) if bHist else None, "VADJRSN": None,
            "VCONFSTAT": "CONFIRMED" if bHist else "PENDING",
            "VPAYSTAT": "PAID" if bHist else "UNPAID",
            "MPAIDAMT": pC["MBASEAMT"] if bHist else to_d128(dZERO),
            "ITRANSID": None, "ICONFBY": None, "DCONFIRMED": None,
            "BHISTORIC": "Y" if bHist else "N", "VSTATUS": "ACTIVE",
        })
    return aOut


def _hist_count(pC: dict, pDates: list[date], pGoLive: date | None) -> int:
    nBefore = sum(1 for d in pDates if pGoLive and d < pGoLive)
    sRaw = pC.get("_histPaidRaw")
    if sRaw in (None, ""):
        return nBefore  # default: semua jadwal sebelum go-live dianggap sudah dibayar
    try:
        nHist = int(sRaw)
    except (TypeError, ValueError):
        raise TxnError(422, "Number of installments already paid must be a number") from None
    if not 0 <= nHist <= nBefore:
        raise TxnError(422, f"Already paid must be 0-{nBefore} (installments due before the start date)")
    return nHist


def create_contract(pDb, pUser: dict, pIn: dict, pTxn) -> dict:
    dGoLive = _golive(pDb)
    if not dGoLive:
        raise TxnError(409, "Set the start date first (Users & Settings → Initial Setup)")
    vC = _clean_contract(pDb, pIn, pUser)
    nY, nM = vC.pop("_first")
    aDates = _schedule_dates(nY, nM, vC["ITENOR"], vC["IDUEDAY"])
    nHist = _hist_count(vC, aDates, dGoLive)
    vC.pop("_histPaidRaw")
    if vC["MHISTPAID"] is not None and nHist == 0:
        raise TxnError(422, "Total already paid needs at least 1 installment paid before the start date")

    dNow = now_utc()
    iId = next_seq(pDb, "SE_MSTINSTALLS")
    vDoc = dict(vC, IINSTLID=iId, IUSERID=pUser["IUSERID"], IHISTPAID=nHist, VSTATUS="ACTIVE",
                DCREATED=dNow, DUPDATED=dNow)
    aScheds = _build_schedules(pDb, pUser, iId, vC, aDates, nHist, dGoLive)

    def work(pSession):
        pDb[sCOL_I].insert_one(vDoc, session=pSession)
        pDb[sCOL_S].insert_many(aScheds, session=pSession)

    pTxn(work)
    _refresh_contract_status(pDb, iId)
    write_audit(pDb, pUser["IUSERID"], "INSTALL_CREATED", "INSTALL", iId,
                {"Provider": vC["VPROVIDER"], "Base": str(to_dec(vC["MBASEAMT"])), "Tenor": vC["ITENOR"],
                 "HistPaid": nHist})
    aWarn = []
    if vC["MPRINCIPAL"] is not None and to_dec(vC["MBASEAMT"]) < to_dec(vC["MPRINCIPAL"]) / vC["ITENOR"]:
        aWarn.append("Installment is lower than principal per month. Check the numbers.")
    return {"InstallmentId": iId, "Warnings": aWarn}


def _own_contract(pDb, pUser: dict, pId: int) -> dict:
    vC = pDb[sCOL_I].find_one({"IINSTLID": pId})
    if not vC:
        raise TxnError(404, "Installment not found")
    if vC["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only change your own installments")
    return vC


def _has_real_activity(pDb, pId: int) -> bool:
    """Ada Confirm/pembayaran setelah go-live (bukan historis)?"""
    return bool(pDb[sCOL_S].find_one({"IINSTLID": pId, "BHISTORIC": "N", "$or": [
        {"VCONFSTAT": "CONFIRMED"}, {"VPAYSTAT": {"$ne": "UNPAID"}}]}))


def update_contract(pDb, pUser: dict, pId: int, pIn: dict, pTxn) -> dict:
    vOld = _own_contract(pDb, pUser, pId)
    if vOld["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Only active installments can be edited")
    if _has_real_activity(pDb, pId):
        # Sudah ada Confirm/pembayaran: hanya nama, catatan & mode default
        sProvider = " ".join(str(pIn.get("provider") or "").split())
        if not 1 <= len(sProvider) <= 50:
            raise TxnError(422, "Provider / name must be 1-50 characters")
        sMode = str(pIn.get("defaultMode") or vOld["VDEFMODE"]).upper()
        if sMode not in ("FLAT", "ADJUSTMENT"):
            raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")
        vSet = {"VPROVIDER": sProvider, "VNOTE": clean_note(pIn.get("note")), "VDEFMODE": sMode, "DUPDATED": now_utc()}
        if vOld["VLIABTYPE"] == "CREDITCARD":  # kartunya tetap boleh dipilih / diganti
            vSet["ICARDWID"] = _card(pDb, pUser, pIn, "CREDITCARD")
        pDb[sCOL_I].update_one({"IINSTLID": pId}, {"$set": vSet})
        pDb[sCOL_S].update_many({"IINSTLID": pId, "VCONFSTAT": "PENDING", "VSTATUS": "ACTIVE"},
                                {"$set": {"VMODE": sMode}})
        write_audit(pDb, pUser["IUSERID"], "INSTALL_UPDATED", "INSTALL", pId, {"Limited": True})
        return {"InstallmentId": pId, "Warnings": ["Only name, note and default mode were changed because bills "
                                                   "were already confirmed or paid."]}

    # Belum ada aktivitas: kontrak & jadwal dibuat ulang
    dGoLive = _golive(pDb)
    vC = _clean_contract(pDb, pIn, pUser)
    nY, nM = vC.pop("_first")
    aDates = _schedule_dates(nY, nM, vC["ITENOR"], vC["IDUEDAY"])
    nHist = _hist_count(vC, aDates, dGoLive)
    vC.pop("_histPaidRaw")
    aScheds = _build_schedules(pDb, pUser, pId, vC, aDates, nHist, dGoLive)

    def work(pSession):
        pDb[sCOL_S].delete_many({"IINSTLID": pId}, session=pSession)
        pDb[sCOL_S].insert_many(aScheds, session=pSession)
        pDb[sCOL_I].update_one({"IINSTLID": pId}, {"$set": dict(vC, IHISTPAID=nHist, DUPDATED=now_utc())},
                               session=pSession)

    pTxn(work)
    _refresh_contract_status(pDb, pId)
    write_audit(pDb, pUser["IUSERID"], "INSTALL_UPDATED", "INSTALL", pId, {"Regenerated": True})
    return {"InstallmentId": pId, "Warnings": []}


def cancel_contract(pDb, pUser: dict, pId: int, pReason: str) -> None:
    vC = _own_contract(pDb, pUser, pId)
    pReason = clean_reason(pReason)
    if vC["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Installment is not active")
    if _has_real_activity(pDb, pId):
        raise TxnError(409, "Bills were already confirmed or paid. Use 'Close early' instead.")
    pDb[sCOL_S].update_many({"IINSTLID": pId}, {"$set": {"VSTATUS": "CANCELLED"}})
    pDb[sCOL_I].update_one({"IINSTLID": pId}, {"$set": {"VSTATUS": "CANCELLED", "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "INSTALL_CANCELLED", "INSTALL", pId, {"Reason": pReason})


def close_early(pDb, pUser: dict, pId: int, pIn: dict) -> dict:
    """Pelunasan dipercepat: jadwal masa depan yang belum dikonfirmasi & belum dibayar -> CANCELLED,
    sisa pelunasan menjadi 1 jadwal tambahan (FLAT)."""
    vC = _own_contract(pDb, pUser, pId)
    if vC["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Installment is not active")
    try:
        dPayoff = parse_amount(pIn.get("payoffAmount"), "Payoff amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dPayoff <= 0:
        raise TxnError(422, "Payoff amount must be greater than 0")
    try:
        dDue = date.fromisoformat(str(pIn.get("dueDate")))
    except ValueError:
        raise TxnError(422, "Payoff date is invalid") from None
    try:
        sPeriod = prd.assert_date_writable(pDb, dDue)
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    aCancel = [v["ISCHEDID"] for v in pDb[sCOL_S].find({
        "IINSTLID": pId, "VSTATUS": "ACTIVE", "VCONFSTAT": "PENDING", "VPAYSTAT": "UNPAID",
        "DDUEDATE": {"$gte": wib_start(dDue)}})]
    if not aCancel:
        raise TxnError(409, "No upcoming unconfirmed bills to replace")
    nSeq = pDb[sCOL_S].find_one({"IINSTLID": pId}, sort=[("ISEQNO", -1)])["ISEQNO"] + 1
    pDb[sCOL_S].update_many({"ISCHEDID": {"$in": aCancel}}, {"$set": {"VSTATUS": "CANCELLED"}})
    pDb[sCOL_S].insert_one({
        "ISCHEDID": next_seq(pDb, "SE_TXNSCHEDS"), "IINSTLID": pId, "IUSERID": pUser["IUSERID"], "ISEQNO": nSeq,
        "VPERIODCD": sPeriod, "DDUEDATE": wib_start(dDue), "DRECOGDT": wib_start(dDue),
        "BEARLYPAY": "N",
        "VMODE": "FLAT", "MBASEAMT": to_d128(dPayoff),
        "MACTUALAMT": None, "MCONFAMT": None, "MDIFFAMT": None, "VADJRSN": "Early payoff",
        "VCONFSTAT": "PENDING", "VPAYSTAT": "UNPAID", "MPAIDAMT": to_d128(dZERO), "ITRANSID": None,
        "ICONFBY": None, "DCONFIRMED": None, "BHISTORIC": "N", "VSTATUS": "ACTIVE", "BPAYOFF": "Y",
    })
    write_audit(pDb, pUser["IUSERID"], "INSTALL_CLOSE_EARLY", "INSTALL", pId,
                {"Payoff": str(dPayoff), "Cancelled": len(aCancel), "Due": dDue.isoformat()})
    return {"Cancelled": len(aCancel)}


def count_due_before_golive(pDb, pFirstDueMonth: str, pTenor: int, pDueDay: int) -> int:
    """Untuk saran 'sudah dibayar berapa kali' di form (Initial Setup langkah 4)."""
    dGoLive = _golive(pDb)
    try:
        nY, nM = int(pFirstDueMonth[:4]), int(pFirstDueMonth[5:7])
        aDates = _schedule_dates(nY, nM, max(1, min(pTenor, nMAX_TENOR)), max(1, min(pDueDay, 31)))
    except (ValueError, IndexError):
        return 0
    return sum(1 for d in aDates if dGoLive and d < dGoLive)
