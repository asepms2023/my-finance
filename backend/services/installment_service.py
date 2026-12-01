# =========================
# INSTALLMENTS & BILLS (BRD 6.4, 6.10 langkah 4, Formula C, D, G)
# 3 peristiwa terpisah:
#   1) Confirm (PROCMYFFAFINPOSTBILL) = menetapkan nominal tagihan + membuat Debt Expense (tanpa dompet)
#   2) Expense recognition = per cicilan (Debt Expense di periode jatuh tempo)
#   3) Payment (PROCMYFFAFINRECORDPAY) = uang keluar dari dompet
# Confirm tidak pernah mengurangi saldo dompet.
# =========================
import calendar
from datetime import date, timedelta
from decimal import Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services import period_service as prd
from services.txn_common import TxnError, check_date, clean_note, clean_reason, partner_of, period_options
from services.wallet_service import wallet_balances

sCOL_I = "MYFFAFIN_MSTINSTALLS"
sCOL_S = "MYFFAFIN_TXNSCHEDS"
sCOL_P = "MYFFAFIN_TXNPAYMENTS"
sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_W = "MYFFAFIN_MSTWALLETS"

aLIAB = ("PAYLATER", "CREDITCARD", "LOAN", "OTHER")
nMAX_TENOR = 120
nDUE_SOON_DAYS = 3


# =========================
# UTIL
# =========================
def due_date(nYear: int, nMonth: int, nDueDay: int) -> date:
    return date(nYear, nMonth, min(nDueDay, calendar.monthrange(nYear, nMonth)[1]))


def _add_month(nYear: int, nMonth: int, nDelta: int) -> tuple[int, int]:
    nIdx = nYear * 12 + nMonth - 1 + nDelta
    return nIdx // 12, nIdx % 12 + 1


def _golive(vDb) -> date | None:
    vG = prd.get_global_config(vDb)
    return wib_date(vG["DGOLIVE"]) if vG.get("DGOLIVE") else None


def _period_for_due(vDb, dDue: date, dGoLive: date | None) -> str:
    """Jadwal sejak go-live: periode yang memuat tanggal jatuh tempo (dibuat bila perlu).
    Jadwal sebelum go-live: kode periode alami saja (tidak membuat periode historis)."""
    if dGoLive and dDue < dGoLive:
        return prd.natural_code_for(dDue, int(prd.get_global_config(vDb)["ISTARTDAY"]))
    return prd.ensure_period(vDb, dDue)["VPERIODCD"]


def conf_amount(vS: dict) -> Decimal:
    return to_dec(vS.get("MCONFAMT")) if vS.get("VCONFSTAT") == "CONFIRMED" else to_dec(vS.get("MBASEAMT"))


def outstanding(vS: dict) -> Decimal:
    if vS.get("VSTATUS") == "CANCELLED" or vS.get("VPAYSTAT") == "PAID":
        return dZERO
    return conf_amount(vS) - to_dec(vS.get("MPAIDAMT"))


def _pay_status(dPaid: Decimal, dConf: Decimal) -> str:
    return "UNPAID" if dPaid == 0 else ("PARTIAL" if dPaid < dConf else "PAID")


def debt_outstanding(vDb, iUserId: int) -> Decimal:
    """Formula C.7 (bagian cicilan): jadwal belum PAID & tidak CANCELLED."""
    return sum((outstanding(v) for v in vDb[sCOL_S].find(
        {"IUSERID": iUserId, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}})), dZERO)


def debt_plan(vDb, iUserId: int, sPeriod: str) -> Decimal:
    """Formula D (revisi): rencana kewajiban per periode.
    - Tagihan berjatuh tempo di periode ini: nominal (Confirm, atau estimasi + buffer ADJUSTMENT)
      dikurangi bagian yang sudah dibayar lebih awal
    - Ditambah pembayaran lebih awal yang dilakukan di periode ini (untuk tagihan periode mana pun)"""
    dBuf = to_dec(prd.get_global_config(vDb).get("NBUFFERPCT"))
    dTotal = dZERO
    for v in vDb[sCOL_S].find({"IUSERID": iUserId, "VPERIODCD": sPeriod, "VSTATUS": "ACTIVE"}):
        if v.get("VCONFSTAT") == "CONFIRMED":
            dEst = to_dec(v["MCONFAMT"])
        elif v.get("VMODE") == "ADJUSTMENT":
            dEst = to_dec(v["MBASEAMT"]) * (1 + dBuf)
        else:
            dEst = to_dec(v["MBASEAMT"])
        dTotal += max(dZERO, dEst - to_dec(v.get("MEARLYPAID")))
    for p in vDb[sCOL_P].find({"IUSERID": iUserId, "VPERIODCD": sPeriod, "VSTATUS": "VALID", "BEARLY": "Y"}):
        dTotal += to_dec(p["MPAYAMT"])
    return dTotal.quantize(Decimal("0.01"))


# =========================
# KONTRAK: VALIDASI & PEMBUATAN JADWAL (PROCMYFFAFINGENSCHED)
# =========================
def _clean_contract(vDb, vIn: dict) -> dict:
    sProvider = " ".join(str(vIn.get("provider") or "").split())
    if not 1 <= len(sProvider) <= 50:
        raise TxnError(422, "Provider / name must be 1-50 characters")
    sLiab = str(vIn.get("liabType") or "").upper()
    if sLiab not in aLIAB:
        raise TxnError(422, "Type must be PAYLATER, CREDITCARD, LOAN or OTHER")
    sMode = str(vIn.get("defaultMode") or "FLAT").upper()
    if sMode not in ("FLAT", "ADJUSTMENT"):
        raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")
    try:
        dBase = parse_amount(vIn.get("baseAmount"), "Monthly installment")
        dPrincipal = parse_amount(vIn["principal"], "Total loan") if vIn.get("principal") not in (None, "", "0", 0) \
            else None
        dHistPaid = parse_amount(vIn["histPaidAmount"], "Total already paid") \
            if vIn.get("histPaidAmount") not in (None, "", "0", 0) else None
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dBase <= 0:
        raise TxnError(422, "Monthly installment must be greater than 0")
    try:
        nTenor = int(vIn.get("tenor") or 0)
        nDueDay = int(vIn.get("dueDay") or 0)
    except (TypeError, ValueError):
        raise TxnError(422, "Tenor and due day must be numbers") from None
    if not 1 <= nTenor <= nMAX_TENOR:
        raise TxnError(422, f"Tenor must be 1-{nMAX_TENOR} months")
    if not 1 <= nDueDay <= 31:
        raise TxnError(422, "Due day must be 1-31")
    sFirst = str(vIn.get("firstDueMonth") or "")
    try:
        nY, nM = int(sFirst[:4]), int(sFirst[5:7])
        date(nY, nM, 1)
    except (ValueError, IndexError):
        raise TxnError(422, "First due month is invalid (YYYY-MM)") from None

    vCat = vDb["MYFFAFIN_MSTCATEGRS"].find_one({"VCATTYPE": "DEBT", "BACTIVE": "Y",
                                                **({"ICATID": int(vIn["categoryId"])} if vIn.get("categoryId") else {})})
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
        "VNOTE": clean_note(vIn.get("note")),
        "_first": (nY, nM), "_histPaidRaw": vIn.get("histPaidCount"),
    }


def _schedule_dates(nY: int, nM: int, nTenor: int, nDueDay: int) -> list[date]:
    return [due_date(*_add_month(nY, nM, i), nDueDay) for i in range(nTenor)]


def _build_schedules(vDb, vUser: dict, iInstlId: int, vC: dict, aDates: list[date], nHistPaid: int,
                     dGoLive: date | None) -> list[dict]:
    sGoLiveCode = prd.ensure_period(vDb, dGoLive)["VPERIODCD"] if dGoLive else None
    aOut = []
    for i, dDue in enumerate(aDates, start=1):
        bBefore = bool(dGoLive and dDue < dGoLive)
        bHist = bBefore and i <= nHistPaid
        sPeriod = _period_for_due(vDb, dDue, dGoLive)
        if bBefore and not bHist:
            sPeriod = sGoLiveCode  # belum dibayar sebelum go-live -> Overdue di periode go-live
        aOut.append({
            "ISCHEDID": next_seq(vDb, "SE_TXNSCHEDS"), "IINSTLID": iInstlId, "IUSERID": vUser["IUSERID"],
            "ISEQNO": i, "VPERIODCD": sPeriod, "DDUEDATE": wib_start(dDue),
            "DRECOGDT": wib_start(dDue),
            "BEARLYPAY": "N", "VMODE": vC["VDEFMODE"],
            "MBASEAMT": vC["MBASEAMT"],
            "MACTUALAMT": vC["MBASEAMT"] if bHist else None, "MCONFAMT": vC["MBASEAMT"] if bHist else None,
            "MDIFFAMT": to_d128(dZERO) if bHist else None, "VADJRSN": None,
            "VCONFSTAT": "CONFIRMED" if bHist else "PENDING",
            "VPAYSTAT": "PAID" if bHist else "UNPAID",
            "MPAIDAMT": vC["MBASEAMT"] if bHist else to_d128(dZERO),
            "ITRANSID": None, "ICONFBY": None, "DCONFIRMED": None,
            "BHISTORIC": "Y" if bHist else "N", "VSTATUS": "ACTIVE",
        })
    return aOut


def _hist_count(vC: dict, aDates: list[date], dGoLive: date | None) -> int:
    nBefore = sum(1 for d in aDates if dGoLive and d < dGoLive)
    sRaw = vC.get("_histPaidRaw")
    if sRaw in (None, ""):
        return nBefore  # default: semua jadwal sebelum go-live dianggap sudah dibayar
    try:
        nHist = int(sRaw)
    except (TypeError, ValueError):
        raise TxnError(422, "Number of installments already paid must be a number") from None
    if not 0 <= nHist <= nBefore:
        raise TxnError(422, f"Already paid must be 0-{nBefore} (installments due before go-live)")
    return nHist


def create_contract(vDb, vUser: dict, vIn: dict, fnTxn) -> dict:
    dGoLive = _golive(vDb)
    if not dGoLive:
        raise TxnError(409, "Set the go-live date first (Users & Settings → Initial Setup)")
    vC = _clean_contract(vDb, vIn)
    nY, nM = vC.pop("_first")
    aDates = _schedule_dates(nY, nM, vC["ITENOR"], vC["IDUEDAY"])
    nHist = _hist_count(vC, aDates, dGoLive)
    vC.pop("_histPaidRaw")
    if vC["MHISTPAID"] is not None and nHist == 0:
        raise TxnError(422, "Total already paid needs at least 1 installment paid before go-live")

    dNow = now_utc()
    iId = next_seq(vDb, "SE_MSTINSTALLS")
    vDoc = dict(vC, IINSTLID=iId, IUSERID=vUser["IUSERID"], IHISTPAID=nHist, VSTATUS="ACTIVE",
                DCREATED=dNow, DUPDATED=dNow)
    aScheds = _build_schedules(vDb, vUser, iId, vC, aDates, nHist, dGoLive)

    def work(vSession):
        vDb[sCOL_I].insert_one(vDoc, session=vSession)
        vDb[sCOL_S].insert_many(aScheds, session=vSession)

    fnTxn(work)
    _refresh_contract_status(vDb, iId)
    write_audit(vDb, vUser["IUSERID"], "INSTALL_CREATED", "INSTALL", iId,
                {"Provider": vC["VPROVIDER"], "Base": str(to_dec(vC["MBASEAMT"])), "Tenor": vC["ITENOR"],
                 "HistPaid": nHist})
    aWarn = []
    if vC["MPRINCIPAL"] is not None and to_dec(vC["MBASEAMT"]) < to_dec(vC["MPRINCIPAL"]) / vC["ITENOR"]:
        aWarn.append("Installment is lower than principal per month. Check the numbers.")
    return {"InstallmentId": iId, "Warnings": aWarn}


def _own_contract(vDb, vUser: dict, iId: int) -> dict:
    vC = vDb[sCOL_I].find_one({"IINSTLID": iId})
    if not vC:
        raise TxnError(404, "Installment not found")
    if vC["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(403, "You can only change your own installments")
    return vC


def _has_real_activity(vDb, iId: int) -> bool:
    """Ada Confirm/pembayaran setelah go-live (bukan historis)?"""
    return bool(vDb[sCOL_S].find_one({"IINSTLID": iId, "BHISTORIC": "N", "$or": [
        {"VCONFSTAT": "CONFIRMED"}, {"VPAYSTAT": {"$ne": "UNPAID"}}]}))


def update_contract(vDb, vUser: dict, iId: int, vIn: dict, fnTxn) -> dict:
    vOld = _own_contract(vDb, vUser, iId)
    if vOld["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Only active installments can be edited")
    if _has_real_activity(vDb, iId):
        # Sudah ada Confirm/pembayaran: hanya nama, catatan & mode default
        sProvider = " ".join(str(vIn.get("provider") or "").split())
        if not 1 <= len(sProvider) <= 50:
            raise TxnError(422, "Provider / name must be 1-50 characters")
        sMode = str(vIn.get("defaultMode") or vOld["VDEFMODE"]).upper()
        if sMode not in ("FLAT", "ADJUSTMENT"):
            raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")
        vDb[sCOL_I].update_one({"IINSTLID": iId}, {"$set": {
            "VPROVIDER": sProvider, "VNOTE": clean_note(vIn.get("note")), "VDEFMODE": sMode, "DUPDATED": now_utc()}})
        vDb[sCOL_S].update_many({"IINSTLID": iId, "VCONFSTAT": "PENDING", "VSTATUS": "ACTIVE"},
                                {"$set": {"VMODE": sMode}})
        write_audit(vDb, vUser["IUSERID"], "INSTALL_UPDATED", "INSTALL", iId, {"Limited": True})
        return {"InstallmentId": iId, "Warnings": ["Only name, note and default mode were changed because bills "
                                                   "were already confirmed or paid."]}

    # Belum ada aktivitas: kontrak & jadwal dibuat ulang
    dGoLive = _golive(vDb)
    vC = _clean_contract(vDb, vIn)
    nY, nM = vC.pop("_first")
    aDates = _schedule_dates(nY, nM, vC["ITENOR"], vC["IDUEDAY"])
    nHist = _hist_count(vC, aDates, dGoLive)
    vC.pop("_histPaidRaw")
    aScheds = _build_schedules(vDb, vUser, iId, vC, aDates, nHist, dGoLive)

    def work(vSession):
        vDb[sCOL_S].delete_many({"IINSTLID": iId}, session=vSession)
        vDb[sCOL_S].insert_many(aScheds, session=vSession)
        vDb[sCOL_I].update_one({"IINSTLID": iId}, {"$set": dict(vC, IHISTPAID=nHist, DUPDATED=now_utc())},
                               session=vSession)

    fnTxn(work)
    _refresh_contract_status(vDb, iId)
    write_audit(vDb, vUser["IUSERID"], "INSTALL_UPDATED", "INSTALL", iId, {"Regenerated": True})
    return {"InstallmentId": iId, "Warnings": []}


def cancel_contract(vDb, vUser: dict, iId: int, sReason: str) -> None:
    vC = _own_contract(vDb, vUser, iId)
    sReason = clean_reason(sReason)
    if vC["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Installment is not active")
    if _has_real_activity(vDb, iId):
        raise TxnError(409, "Bills were already confirmed or paid. Use 'Close early' instead.")
    vDb[sCOL_S].update_many({"IINSTLID": iId}, {"$set": {"VSTATUS": "CANCELLED"}})
    vDb[sCOL_I].update_one({"IINSTLID": iId}, {"$set": {"VSTATUS": "CANCELLED", "DUPDATED": now_utc()}})
    write_audit(vDb, vUser["IUSERID"], "INSTALL_CANCELLED", "INSTALL", iId, {"Reason": sReason})


def close_early(vDb, vUser: dict, iId: int, vIn: dict) -> dict:
    """Pelunasan dipercepat: jadwal masa depan yang belum dikonfirmasi & belum dibayar -> CANCELLED,
    sisa pelunasan menjadi 1 jadwal tambahan (FLAT)."""
    vC = _own_contract(vDb, vUser, iId)
    if vC["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Installment is not active")
    try:
        dPayoff = parse_amount(vIn.get("payoffAmount"), "Payoff amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dPayoff <= 0:
        raise TxnError(422, "Payoff amount must be greater than 0")
    try:
        dDue = date.fromisoformat(str(vIn.get("dueDate")))
    except ValueError:
        raise TxnError(422, "Payoff date is invalid") from None
    try:
        sPeriod = prd.assert_date_writable(vDb, dDue)
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    aCancel = [v["ISCHEDID"] for v in vDb[sCOL_S].find({
        "IINSTLID": iId, "VSTATUS": "ACTIVE", "VCONFSTAT": "PENDING", "VPAYSTAT": "UNPAID",
        "DDUEDATE": {"$gte": wib_start(dDue)}})]
    if not aCancel:
        raise TxnError(409, "No upcoming unconfirmed bills to replace")
    nSeq = vDb[sCOL_S].find_one({"IINSTLID": iId}, sort=[("ISEQNO", -1)])["ISEQNO"] + 1
    vDb[sCOL_S].update_many({"ISCHEDID": {"$in": aCancel}}, {"$set": {"VSTATUS": "CANCELLED"}})
    vDb[sCOL_S].insert_one({
        "ISCHEDID": next_seq(vDb, "SE_TXNSCHEDS"), "IINSTLID": iId, "IUSERID": vUser["IUSERID"], "ISEQNO": nSeq,
        "VPERIODCD": sPeriod, "DDUEDATE": wib_start(dDue), "DRECOGDT": wib_start(dDue),
        "BEARLYPAY": "N",
        "VMODE": "FLAT", "MBASEAMT": to_d128(dPayoff),
        "MACTUALAMT": None, "MCONFAMT": None, "MDIFFAMT": None, "VADJRSN": "Early payoff",
        "VCONFSTAT": "PENDING", "VPAYSTAT": "UNPAID", "MPAIDAMT": to_d128(dZERO), "ITRANSID": None,
        "ICONFBY": None, "DCONFIRMED": None, "BHISTORIC": "N", "VSTATUS": "ACTIVE", "BPAYOFF": "Y",
    })
    write_audit(vDb, vUser["IUSERID"], "INSTALL_CLOSE_EARLY", "INSTALL", iId,
                {"Payoff": str(dPayoff), "Cancelled": len(aCancel), "Due": dDue.isoformat()})
    return {"Cancelled": len(aCancel)}


def _refresh_contract_status(vDb, iId: int) -> None:
    """Kontrak CLOSED otomatis bila semua jadwal aktif sudah PAID (dibuka lagi bila pembayaran di-void)."""
    vC = vDb[sCOL_I].find_one({"IINSTLID": iId})
    if not vC or vC["VSTATUS"] == "CANCELLED":
        return
    bOpen = vDb[sCOL_S].find_one({"IINSTLID": iId, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}})
    sNew = "ACTIVE" if bOpen else "CLOSED"
    if sNew != vC["VSTATUS"]:
        vDb[sCOL_I].update_one({"IINSTLID": iId}, {"$set": {"VSTATUS": sNew, "DUPDATED": now_utc()}})


# =========================
# PENGAKUAN EXPENSE CICILAN (revisi BRD 6.4 & 4.3)
# Tagihan selalu TAMPIL di periode jatuh tempo (VPERIODCD).
# Expense dipecah mengikuti kapan uang keluar:
#   - Setiap pembayaran SEBELUM jatuh tempo -> expense sendiri (VSOURCE = INSTALLPAY) di tanggal & periode bayarnya
#   - Sisa tagihan (belum dibayar, atau dibayar pada/setelah jatuh tempo) -> 1 expense (VSOURCE = INSTALLMENT)
#     di tanggal jatuh tempo, sehingga tagihan telat tetap terhitung di bulannya
# Total semua bagian = nominal Confirm (tidak pernah terhitung dua kali).
# =========================
def _home_period(vDb, vS: dict) -> str:
    dDue = wib_date(vS["DDUEDATE"])
    dGoLive = _golive(vDb)
    if dGoLive and dDue < dGoLive:
        return prd.ensure_period(vDb, dGoLive)["VPERIODCD"]  # overdue sebelum go-live -> periode go-live
    return prd.ensure_period(vDb, dDue)["VPERIODCD"]


def _trans_doc(vS: dict, vC: dict, iUserId: int, dDate: date, sPeriod: str, dAmount: Decimal, sSource: str,
               sNote: str, iPayId: int | None, vDb) -> dict:
    dNow = now_utc()
    return {
        "ITRANSID": next_seq(vDb, "SE_TXNTRANS"), "DTRANSDT": wib_start(dDate), "VPERIODCD": sPeriod,
        "IUSERID": iUserId, "IWALLETID": None, "ICATID": vC["ICATID"], "VTRANSTYPE": "EXPENSE",
        "MAMOUNT": to_d128(dAmount), "VNOTE": sNote, "VSOURCE": sSource, "ISCHEDID": vS["ISCHEDID"], "IPAYID": iPayId,
        "ITRFID": None, "IRECITID": None, "ISPLITID": None, "VSTATUS": "ACTIVE", "VVOIDRSN": None,
        "ICREATEDBY": iUserId, "DCREATED": dNow, "DUPDATED": dNow,
    }


def _sync_recognition(vDb, iSchedId: int, vSession=None) -> None:
    vS = vDb[sCOL_S].find_one({"ISCHEDID": iSchedId}, session=vSession)
    if not vS or vS.get("BHISTORIC") == "Y" or vS["VSTATUS"] != "ACTIVE":
        return
    vC = vDb[sCOL_I].find_one({"IINSTLID": vS["IINSTLID"]}, session=vSession)
    dDue = wib_date(vS["DDUEDATE"])
    dGoLive = _golive(vDb)
    sHome = _home_period(vDb, vS)
    sLabel = f"{vC['VPROVIDER']} {vS['ISEQNO']}/{vC['ITENOR']}"

    aPays = list(vDb[sCOL_P].find({"ISCHEDID": iSchedId, "VSTATUS": "VALID"}, session=vSession).sort("DPAYDATE", 1))
    aEarly = [p for p in aPays if wib_date(p["DPAYDATE"]) < dDue]
    vEarlyIds = {p["IPAYID"] for p in aEarly}
    vDb[sCOL_P].update_many({"ISCHEDID": iSchedId}, {"$set": {"BEARLY": "N"}}, session=vSession)
    if vEarlyIds:
        vDb[sCOL_P].update_many({"IPAYID": {"$in": list(vEarlyIds)}}, {"$set": {"BEARLY": "Y"}}, session=vSession)
    dEarly = sum((to_dec(p["MPAYAMT"]) for p in aEarly), dZERO)

    vDb[sCOL_S].update_one({"ISCHEDID": iSchedId}, {"$set": {
        "VPERIODCD": sHome, "DRECOGDT": vS["DDUEDATE"],
        "MEARLYPAID": to_d128(dEarly), "BEARLYPAY": "Y" if dEarly > 0 else "N"}}, session=vSession)

    # Bagian expense yang seharusnya ada
    aWant = []  # (IPAYID|None, tanggal, periode, nominal, sumber, catatan)
    if vS.get("VCONFSTAT") == "CONFIRMED":
        for p in aEarly:
            dPay = wib_date(p["DPAYDATE"])
            aWant.append((p["IPAYID"], max(dPay, dGoLive) if dGoLive else dPay, p["VPERIODCD"],
                          to_dec(p["MPAYAMT"]), "INSTALLPAY",
                          f"{sLabel} · paid early, due {dDue.strftime('%d %b %Y')}"))
        dRest = to_dec(vS["MCONFAMT"]) - dEarly
        if dRest > 0:
            aWant.append((None, max(dDue, dGoLive) if dGoLive else dDue, sHome, dRest, "INSTALLMENT",
                          sLabel + (" · remaining after early payment" if dEarly > 0 else "")))

    # Samakan dengan expense yang ada (ubah di tempat; yang tidak dipakai di-VOID)
    aHave = list(vDb[sCOL_T].find({"ISCHEDID": iSchedId, "VSOURCE": {"$in": ["INSTALLMENT", "INSTALLPAY"]},
                                   "VSTATUS": "ACTIVE"}, session=vSession))
    aUsed = set()
    iMainTrans = None
    for iPayId, dDate, sPeriod, dAmt, sSource, sNote in aWant:
        vMatch = next((t for t in aHave if t["ITRANSID"] not in aUsed and t["VSOURCE"] == sSource
                       and (sSource == "INSTALLMENT" or t.get("IPAYID") == iPayId)), None)
        vSet = {"DTRANSDT": wib_start(dDate), "VPERIODCD": sPeriod, "MAMOUNT": to_d128(dAmt), "VNOTE": sNote,
                "IPAYID": iPayId, "DUPDATED": now_utc()}
        if vMatch:
            aUsed.add(vMatch["ITRANSID"])
            vDb[sCOL_T].update_one({"ITRANSID": vMatch["ITRANSID"]}, {"$set": vSet}, session=vSession)
            iTid = vMatch["ITRANSID"]
        else:
            vDoc = _trans_doc(vS, vC, vS["IUSERID"], dDate, sPeriod, dAmt, sSource, sNote, iPayId, vDb)
            vDb[sCOL_T].insert_one(vDoc, session=vSession)
            iTid = vDoc["ITRANSID"]
        if sSource == "INSTALLMENT" or iMainTrans is None:
            iMainTrans = iTid
    for t in aHave:
        if t["ITRANSID"] not in aUsed:
            vDb[sCOL_T].update_one({"ITRANSID": t["ITRANSID"]}, {"$set": {
                "VSTATUS": "VOID", "VVOIDRSN": "Recalculated from payments", "DVOIDED": now_utc()}}, session=vSession)
    if iMainTrans:
        vDb[sCOL_S].update_one({"ISCHEDID": iSchedId}, {"$set": {"ITRANSID": iMainTrans}}, session=vSession)


# =========================
# CONFIRM (PROCMYFFAFINPOSTBILL)
# =========================
def _own_schedule(vDb, vUser: dict, iSchedId: int) -> dict:
    vS = vDb[sCOL_S].find_one({"ISCHEDID": iSchedId})
    if not vS:
        raise TxnError(404, "Bill not found")
    if vS["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(403, "You can only change your own bills")
    if vS["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "This bill is cancelled")
    if vS.get("BHISTORIC") == "Y":
        raise TxnError(409, "This bill was paid before go-live (history)")
    return vS


def _post_bill(vDb, vUser: dict, vS: dict, sMode: str, dAmount: Decimal, sReason: str | None, vSession) -> int:
    vC = vDb[sCOL_I].find_one({"IINSTLID": vS["IINSTLID"]})
    dGoLive = _golive(vDb)
    dDue = wib_date(vS["DDUEDATE"])
    dTrans = max(dDue, dGoLive) if dGoLive else dDue
    dNow = now_utc()
    # Idempotensi: Debt Expense lama (bila ada) di-VOID dulu, lalu dibuat ulang
    vDb[sCOL_T].update_many({"ISCHEDID": vS["ISCHEDID"], "VSOURCE": {"$in": ["INSTALLMENT", "INSTALLPAY"]},
                             "VSTATUS": "ACTIVE"}, {"$set": {
        "VSTATUS": "VOID", "VVOIDRSN": "Bill re-confirmed", "IVOIDBY": vUser["IUSERID"], "DVOIDED": dNow}},
        session=vSession)
    iTransId = next_seq(vDb, "SE_TXNTRANS")
    vDb[sCOL_T].insert_one({
        "ITRANSID": iTransId, "DTRANSDT": wib_start(dTrans), "VPERIODCD": vS["VPERIODCD"],
        "IUSERID": vUser["IUSERID"], "IWALLETID": None, "ICATID": vC["ICATID"], "VTRANSTYPE": "EXPENSE",
        "MAMOUNT": to_d128(dAmount), "VNOTE": f"{vC['VPROVIDER']} {vS['ISEQNO']}/{vC['ITENOR']}",
        "VSOURCE": "INSTALLMENT", "ISCHEDID": vS["ISCHEDID"], "ITRFID": None, "IRECITID": None, "ISPLITID": None,
        "VSTATUS": "ACTIVE", "VVOIDRSN": None, "ICREATEDBY": vUser["IUSERID"], "DCREATED": dNow, "DUPDATED": dNow,
    }, session=vSession)
    vDb[sCOL_S].update_one({"ISCHEDID": vS["ISCHEDID"]}, {"$set": {
        "VMODE": sMode, "MACTUALAMT": to_d128(dAmount), "MCONFAMT": to_d128(dAmount),
        "MDIFFAMT": to_d128(dAmount - to_dec(vS["MBASEAMT"])), "VADJRSN": sReason, "VCONFSTAT": "CONFIRMED",
        "ITRANSID": iTransId, "ICONFBY": vUser["IUSERID"], "DCONFIRMED": dNow}}, session=vSession)
    _sync_recognition(vDb, vS["ISCHEDID"], vSession)
    return iTransId


def confirm_bill(vDb, vUser: dict, iSchedId: int, vIn: dict, fnTxn) -> None:
    vS = _own_schedule(vDb, vUser, iSchedId)
    if to_dec(vS.get("MPAIDAMT")) > 0:
        raise TxnError(409, "This bill already has payments; void them first to change the amount")
    _assert_in_order(vDb, vS)
    try:
        prd.assert_code_writable(vDb, vS["VPERIODCD"])
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    sMode = str(vIn.get("mode") or vS["VMODE"]).upper()
    if sMode not in ("FLAT", "ADJUSTMENT"):
        raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")
    dBase = to_dec(vS["MBASEAMT"])
    if sMode == "FLAT":
        dAmount, sReason = dBase, None
    else:
        try:
            dAmount = parse_amount(vIn.get("actualAmount"), "Actual amount")
        except MoneyError as vErr:
            raise TxnError(422, str(vErr)) from None
        if dAmount <= 0:
            raise TxnError(422, "Actual amount must be greater than 0")
        sReason = " ".join(str(vIn.get("reason") or "").split()) or None
        if dAmount != dBase and not sReason:
            raise TxnError(422, "Reason is required when the amount differs from the base amount")
        if sReason and len(sReason) > 200:
            raise TxnError(422, "Reason is too long (max 200 characters)")

    fnTxn(lambda vSession: _post_bill(vDb, vUser, vS, sMode, dAmount, sReason, vSession))
    write_audit(vDb, vUser["IUSERID"], "BILL_CONFIRMED", "SCHEDULE", iSchedId,
                {"Mode": sMode, "Amount": str(dAmount), "Base": str(dBase), "Reason": sReason})


# =========================
# RECORD PAYMENT (PROCMYFFAFINRECORDPAY) & VOID PAYMENT
# =========================
def _recalc_paid(vDb, iSchedId: int, vSession=None) -> None:
    vS = vDb[sCOL_S].find_one({"ISCHEDID": iSchedId}, session=vSession)
    dPaid = sum((to_dec(v["MPAYAMT"]) for v in vDb[sCOL_P].find(
        {"ISCHEDID": iSchedId, "VSTATUS": "VALID"}, session=vSession)), dZERO)
    vDb[sCOL_S].update_one({"ISCHEDID": iSchedId}, {"$set": {
        "MPAIDAMT": to_d128(dPaid), "VPAYSTAT": _pay_status(dPaid, conf_amount(vS))}}, session=vSession)
    _sync_recognition(vDb, iSchedId, vSession)


def record_payment(vDb, vUser: dict, iSchedId: int, vIn: dict, fnTxn) -> dict:
    vS = _own_schedule(vDb, vUser, iSchedId)
    _assert_in_order(vDb, vS)
    bAutoConfirm = False
    if vS["VCONFSTAT"] != "CONFIRMED":
        if vS["VMODE"] != "FLAT":
            raise TxnError(409, "Confirm the actual bill amount first (ADJUSTMENT)")
        try:
            prd.assert_code_writable(vDb, vS["VPERIODCD"])
        except prd.PeriodError as vErr:
            raise TxnError(vErr.nHttp, f"Cannot auto-confirm this bill: {vErr.sMessage}") from None
        bAutoConfirm = True

    vW = vDb[sCOL_W].find_one({"IWALLETID": int(vIn.get("walletId") or 0)})
    if not vW:
        raise TxnError(422, "Choose a wallet")
    if vW["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(403, "You can only pay from your own wallets")
    if vW["VSTATUS"] != "ACTIVE":
        raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    if vW["VWALLETTYP"] == "CREDIT":
        raise TxnError(422, "Pay installments from cash or bank / e-wallet")

    try:
        dAmount = parse_amount(vIn.get("amount"), "Amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dAmount <= 0:
        raise TxnError(422, "Amount must be greater than 0")
    dConf = to_dec(vS["MBASEAMT"]) if bAutoConfirm else to_dec(vS["MCONFAMT"])
    dLeft = dConf - to_dec(vS.get("MPAIDAMT"))
    if dAmount > dLeft:
        raise TxnError(422, f"Payment exceeds the remaining bill (Rp {out(dLeft):,})".replace(",", "."))

    try:
        dPay = date.fromisoformat(str(vIn.get("date")))
    except ValueError:
        raise TxnError(422, "Date is invalid") from None
    sPeriod = check_date(vDb, dPay, [vW])
    dNow = now_utc()

    def work(vSession):
        if bAutoConfirm:
            _post_bill(vDb, vUser, vS, "FLAT", to_dec(vS["MBASEAMT"]), None, vSession)
        vDb[sCOL_P].insert_one({
            "IPAYID": next_seq(vDb, "SE_TXNPAYMENTS"), "ISCHEDID": iSchedId, "IUSERID": vUser["IUSERID"],
            "IWALLETID": vW["IWALLETID"], "MPAYAMT": to_d128(dAmount), "DPAYDATE": wib_start(dPay),
            "VPERIODCD": sPeriod, "VNOTE": clean_note(vIn.get("note")), "VSTATUS": "VALID", "VVOIDRSN": None,
            "DCREATED": dNow, "DUPDATED": dNow}, session=vSession)
        _recalc_paid(vDb, iSchedId, vSession)

    fnTxn(work)
    _refresh_contract_status(vDb, vS["IINSTLID"])
    write_audit(vDb, vUser["IUSERID"], "BILL_PAID", "SCHEDULE", iSchedId,
                {"Amount": str(dAmount), "Wallet": vW["IWALLETID"], "AutoConfirm": bAutoConfirm})
    aWarn = []
    if wallet_balances(vDb, [vW])[vW["IWALLETID"]] < 0:
        aWarn.append(f"{vW['VWALLETNM']} balance is now negative. Check the amount.")
    return {"Warnings": aWarn, "AutoConfirmed": bAutoConfirm}


def void_payment(vDb, vUser: dict, iPayId: int, sReason: str, fnTxn) -> None:
    vP = vDb[sCOL_P].find_one({"IPAYID": iPayId})
    if not vP:
        raise TxnError(404, "Payment not found")
    if vP["IUSERID"] != vUser["IUSERID"]:
        raise TxnError(403, "You can only void your own payments")
    if vP["VSTATUS"] != "VALID":
        raise TxnError(409, "Payment is already void")
    sReason = clean_reason(sReason)
    try:
        prd.assert_date_writable(vDb, wib_date(vP["DPAYDATE"]))
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    def work(vSession):
        vDb[sCOL_P].update_one({"IPAYID": iPayId}, {"$set": {
            "VSTATUS": "VOID", "VVOIDRSN": sReason, "DUPDATED": now_utc()}}, session=vSession)
        _recalc_paid(vDb, vP["ISCHEDID"], vSession)

    fnTxn(work)
    vS = vDb[sCOL_S].find_one({"ISCHEDID": vP["ISCHEDID"]})
    _refresh_contract_status(vDb, vS["IINSTLID"])
    write_audit(vDb, vUser["IUSERID"], "PAYMENT_VOID", "PAYMENT", iPayId,
                {"Amount": str(to_dec(vP["MPAYAMT"])), "Reason": sReason})


# =========================
# FORMULA G - BUNGA & BIAYA AKTUAL (FUNCMYFFAFININTEREST)
# =========================
def interest_info(vC: dict, aScheds: list[dict]) -> dict | None:
    dBase = to_dec(vC["MBASEAMT"])
    nTenor = vC["ITENOR"]
    aActive = [v for v in aScheds if v["VSTATUS"] == "ACTIVE"]
    dAdjTot = sum((to_dec(v.get("MDIFFAMT")) for v in aActive
                   if v.get("VCONFSTAT") == "CONFIRMED" and v.get("BHISTORIC") != "Y"), dZERO)
    aHist = [v for v in aActive if v.get("BHISTORIC") == "Y"]
    dHistAdj = (to_dec(vC["MHISTPAID"]) - sum((to_dec(v["MBASEAMT"]) for v in aHist), dZERO)) \
        if vC.get("MHISTPAID") is not None else dZERO
    vOut = {"AdjustmentTotal": out(dAdjTot + dHistAdj), "HistoryAdjustment": out(dHistAdj)}
    if vC.get("MPRINCIPAL") is None:
        return vOut
    dPrin = to_dec(vC["MPRINCIPAL"])
    if dPrin <= 0:
        return vOut
    dPokok = dPrin / nTenor
    dIntMo = dBase - dPokok
    dIntTot = dBase * nTenor - dPrin
    dProj = sum((conf_amount(v) for v in aActive), dZERO) + dHistAdj - dPrin
    q = Decimal("0.01")
    vOut.update({
        "PrincipalPerMonth": out(dPokok.quantize(q)), "InterestPerMonth": out(dIntMo.quantize(q)),
        "InterestTotal": out(dIntTot.quantize(q)),
        "RatePerMonthPct": out((dIntMo / dPrin * 100).quantize(q)),
        "RateTotalPct": out((dIntTot / dPrin * 100).quantize(q)),
        "ProjectedCost": out(dProj.quantize(q)), "ProjectedCostPct": out((dProj / dPrin * 100).quantize(q)),
        "TotalToPay": out(dBase * nTenor),
        "LowInstallment": dBase < dPokok,
    })
    return vOut


# =========================
# TAMPILAN
# =========================
def _next_unpaid_seq(vDb, aInstlIds: list[int]) -> dict:
    """Nomor cicilan aktif terkecil yang belum PAID, per kontrak (cicilan harus dibayar berurutan)."""
    vOut = {}
    for v in vDb[sCOL_S].find({"IINSTLID": {"$in": aInstlIds}, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}},
                              {"IINSTLID": 1, "ISEQNO": 1}):
        if v["IINSTLID"] not in vOut or v["ISEQNO"] < vOut[v["IINSTLID"]]:
            vOut[v["IINSTLID"]] = v["ISEQNO"]
    return vOut


def _assert_in_order(vDb, vS: dict) -> None:
    vPrev = vDb[sCOL_S].find_one({"IINSTLID": vS["IINSTLID"], "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"},
                                  "ISEQNO": {"$lt": vS["ISEQNO"]}}, sort=[("ISEQNO", 1)])
    if vPrev:
        vC = vDb[sCOL_I].find_one({"IINSTLID": vS["IINSTLID"]})
        raise TxnError(409, f"Pay installment {vPrev['ISEQNO']}/{vC['ITENOR']} first (installments are paid in order)")


def _sched_row(vS: dict, vC: dict, dToday: date, vPays: list[dict], bMine: bool, vWallets: dict,
               iNextSeq: int | None = None) -> dict:
    dDue = wib_date(vS["DDUEDATE"])
    dLeft = outstanding(vS)
    bHist = vS.get("BHISTORIC") == "Y"
    bActive = vS["VSTATUS"] == "ACTIVE"
    return {
        "ScheduleId": vS["ISCHEDID"], "InstallmentId": vC["IINSTLID"], "Provider": vC["VPROVIDER"],
        "LiabType": vC["VLIABTYPE"], "Seq": vS["ISEQNO"], "Tenor": vC["ITENOR"], "Period": vS["VPERIODCD"],
        "DueDate": dDue.isoformat(), "Mode": vS["VMODE"], "BaseAmount": out(vS["MBASEAMT"]),
        "ConfirmedAmount": out(vS["MCONFAMT"]) if vS.get("MCONFAMT") is not None else None,
        "DiffAmount": out(vS["MDIFFAMT"]) if vS.get("MDIFFAMT") is not None else None,
        "AdjReason": vS.get("VADJRSN"), "ConfStatus": vS["VCONFSTAT"], "PayStatus": vS["VPAYSTAT"],
        "PaidAmount": out(vS.get("MPAIDAMT")), "Outstanding": out(dLeft), "Status": vS["VSTATUS"],
        "Historic": bHist, "Payoff": vS.get("BPAYOFF") == "Y", "PaidEarly": vS.get("BEARLYPAY") == "Y",
        "EarlyPaid": out(vS.get("MEARLYPAID")),
        "Overdue": bActive and vS["VPAYSTAT"] != "PAID" and dDue < dToday,
        "DueSoon": bActive and vS["VPAYSTAT"] != "PAID" and dToday <= dDue <= dToday + timedelta(days=nDUE_SOON_DAYS),
        "BlockedBy": iNextSeq if (bActive and not bHist and vS["VPAYSTAT"] != "PAID" and iNextSeq
                                  and vS["ISEQNO"] > iNextSeq) else None,
        "CanConfirm": bMine and bActive and not bHist and to_dec(vS.get("MPAIDAMT")) == 0
                      and not (iNextSeq and vS["ISEQNO"] > iNextSeq),
        "CanPay": bMine and bActive and not bHist and vS["VPAYSTAT"] != "PAID"
                  and (vS["VCONFSTAT"] == "CONFIRMED" or vS["VMODE"] == "FLAT")
                  and not (iNextSeq and vS["ISEQNO"] > iNextSeq),
        "Payments": [{"PaymentId": p["IPAYID"], "Date": wib_date(p["DPAYDATE"]).isoformat(),
                      "Amount": out(p["MPAYAMT"]), "Wallet": vWallets.get(p["IWALLETID"], {}).get("VWALLETNM"),
                      "Status": p["VSTATUS"], "VoidReason": p.get("VVOIDRSN"), "Note": p.get("VNOTE"),
                      "Early": p.get("BEARLY") == "Y", "Period": p.get("VPERIODCD"),
                      "CanVoid": bMine and p["VSTATUS"] == "VALID"} for p in vPays],
    }


def _owner(vDb, vUser: dict, sOwner: str) -> tuple[int, bool, dict | None]:
    vPartner = partner_of(vDb, vUser)
    if sOwner == "partner" and vPartner:
        return vPartner["IUSERID"], False, vPartner
    return vUser["IUSERID"], True, vPartner


def bills_view(vDb, vUser: dict, sOwner: str, sPeriod: str | None) -> dict:
    """Tagihan di periode terpilih + tagihan overdue dari periode sebelumnya."""
    iOwner, bMine, vPartner = _owner(vDb, vUser, sOwner)
    vCur = prd.current_period(vDb)
    sPeriod = sPeriod or vCur["VPERIODCD"]
    dToday = today_wib()
    vContracts = {v["IINSTLID"]: v for v in vDb[sCOL_I].find({"IUSERID": iOwner})}
    vFilter = {"IUSERID": iOwner, "VSTATUS": "ACTIVE", "BHISTORIC": {"$ne": "Y"}, "$or": [
        {"VPERIODCD": sPeriod},
        {"VPERIODCD": {"$lt": sPeriod}, "VPAYSTAT": {"$ne": "PAID"}},  # overdue dibawa ke depan
        {"ISCHEDID": {"$in": vDb[sCOL_P].distinct("ISCHEDID", {   # dibayar lebih awal di periode ini
            "IUSERID": iOwner, "VPERIODCD": sPeriod, "VSTATUS": "VALID", "BEARLY": "Y"})}},
    ]}
    aS = list(vDb[sCOL_S].find(vFilter).sort([("DDUEDATE", 1), ("ISCHEDID", 1)]))
    vPays = {}
    for p in vDb[sCOL_P].find({"ISCHEDID": {"$in": [v["ISCHEDID"] for v in aS]}}).sort("DPAYDATE", 1):
        vPays.setdefault(p["ISCHEDID"], []).append(p)
    vWallets = {v["IWALLETID"]: v for v in vDb[sCOL_W].find({"IUSERID": iOwner})}
    vNext = _next_unpaid_seq(vDb, list({v["IINSTLID"] for v in aS}))
    aRows = [_sched_row(v, vContracts[v["IINSTLID"]], dToday, vPays.get(v["ISCHEDID"], []), bMine, vWallets,
                        vNext.get(v["IINSTLID"]))
             for v in aS if v["IINSTLID"] in vContracts]
    aPeriods = period_options(vDb)
    vNext = vDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": prd.add_months(vCur["VPERIODCD"], 1)})
    if vNext and not any(p["Code"] == vNext["VPERIODCD"] for p in aPeriods):
        aPeriods.insert(0, {"Code": vNext["VPERIODCD"], "Label": vNext["VLABEL"], "IsCurrent": False,
                            "Status": vNext["VSTATUS"]})
    return {
        "Owner": "me" if bMine else "partner",
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "Period": sPeriod, "Periods": aPeriods,
        "Summary": {
            "DebtPlan": out(debt_plan(vDb, iOwner, sPeriod)),
            "DebtOutstanding": out(debt_outstanding(vDb, iOwner)),
            "Unpaid": out(sum((outstanding(v) for v in aS), dZERO)),
            "Overdue": sum(1 for r in aRows if r["Overdue"]),
            "DueSoon": sum(1 for r in aRows if r["DueSoon"]),
        },
        "Bills": aRows,
    }


def contracts_view(vDb, vUser: dict, sOwner: str, bIncludeClosed: bool) -> dict:
    iOwner, bMine, vPartner = _owner(vDb, vUser, sOwner)
    vFilter = {"IUSERID": iOwner}
    if not bIncludeClosed:
        vFilter["VSTATUS"] = "ACTIVE"
    aOut = []
    dToday = today_wib()
    for vC in vDb[sCOL_I].find(vFilter).sort([("VSTATUS", 1), ("DSTART", 1)]):
        aS = list(vDb[sCOL_S].find({"IINSTLID": vC["IINSTLID"]}).sort("ISEQNO", 1))
        aActive = [v for v in aS if v["VSTATUS"] == "ACTIVE"]
        vNext = next((v for v in aActive if v["VPAYSTAT"] != "PAID"), None)
        aOut.append({
            "InstallmentId": vC["IINSTLID"], "Provider": vC["VPROVIDER"], "LiabType": vC["VLIABTYPE"],
            "BaseAmount": out(vC["MBASEAMT"]), "DefaultMode": vC["VDEFMODE"], "DueDay": vC["IDUEDAY"],
            "Tenor": vC["ITENOR"], "FirstDue": wib_date(vC["DSTART"]).isoformat(),
            "LastDue": wib_date(vC["DEND"]).isoformat(),
            "Principal": out(vC["MPRINCIPAL"]) if vC.get("MPRINCIPAL") is not None else None,
            "HistPaidCount": vC.get("IHISTPAID", 0),
            "HistPaidAmount": out(vC["MHISTPAID"]) if vC.get("MHISTPAID") is not None else None,
            "Note": vC.get("VNOTE"), "Status": vC["VSTATUS"],
            "PaidCount": sum(1 for v in aActive if v["VPAYSTAT"] == "PAID"),
            "ActiveCount": len(aActive),
            "Outstanding": out(sum((outstanding(v) for v in aActive), dZERO)),
            "NextDue": wib_date(vNext["DDUEDATE"]).isoformat() if vNext else None,
            "NextAmount": out(conf_amount(vNext)) if vNext else None,
            "Overdue": sum(1 for v in aActive if v["VPAYSTAT"] != "PAID" and wib_date(v["DDUEDATE"]) < dToday),
            "Interest": interest_info(vC, aS),
            "Locked": _has_real_activity(vDb, vC["IINSTLID"]),
            "CanEdit": bMine and vC["VSTATUS"] == "ACTIVE",
        })
    return {"Owner": "me" if bMine else "partner",
            "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
            "Contracts": aOut}


def contract_detail(vDb, vUser: dict, iId: int) -> dict:
    vC = vDb[sCOL_I].find_one({"IINSTLID": iId})
    if not vC:
        raise TxnError(404, "Installment not found")
    bMine = vC["IUSERID"] == vUser["IUSERID"]
    aS = list(vDb[sCOL_S].find({"IINSTLID": iId}).sort("ISEQNO", 1))
    vPays = {}
    for p in vDb[sCOL_P].find({"ISCHEDID": {"$in": [v["ISCHEDID"] for v in aS]}}).sort("DPAYDATE", 1):
        vPays.setdefault(p["ISCHEDID"], []).append(p)
    vWallets = {v["IWALLETID"]: v for v in vDb[sCOL_W].find({"IUSERID": vC["IUSERID"]})}
    dToday = today_wib()
    iNext = _next_unpaid_seq(vDb, [iId]).get(iId)
    return {"Schedules": [_sched_row(v, vC, dToday, vPays.get(v["ISCHEDID"], []), bMine, vWallets, iNext)
                          for v in aS],
            "Interest": interest_info(vC, aS)}


def form_options(vDb, vUser: dict) -> dict:
    aW = list(vDb[sCOL_W].find({"IUSERID": vUser["IUSERID"], "VSTATUS": "ACTIVE",
                                "VWALLETTYP": {"$ne": "CREDIT"}}).sort("VWALLETNM", 1))
    vBal = wallet_balances(vDb, aW)
    dGoLive = _golive(vDb)
    return {
        "Wallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Balance": out(vBal[v["IWALLETID"]])}
                    for v in aW],
        "Categories": [{"CategoryId": v["ICATID"], "Name": v["VCATNM"]}
                       for v in vDb["MYFFAFIN_MSTCATEGRS"].find({"VCATTYPE": "DEBT", "BACTIVE": "Y"})],
        "GoLive": dGoLive.isoformat() if dGoLive else None,
        "MaxTenor": nMAX_TENOR,
    }


def count_due_before_golive(vDb, sFirstDueMonth: str, nTenor: int, nDueDay: int) -> int:
    """Untuk saran 'sudah dibayar berapa kali' di form (Initial Setup langkah 4)."""
    dGoLive = _golive(vDb)
    try:
        nY, nM = int(sFirstDueMonth[:4]), int(sFirstDueMonth[5:7])
        aDates = _schedule_dates(nY, nM, max(1, min(nTenor, nMAX_TENOR)), max(1, min(nDueDay, 31)))
    except (ValueError, IndexError):
        return 0
    return sum(1 for d in aDates if dGoLive and d < dGoLive)
