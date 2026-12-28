# =========================
# RECURRING - item "To confirm" per periode (BRD 6.11, MYFFAFIN_TXNRECURS, PROCMYFFAFINGENRECUR)
# - PENDING: belum memengaruhi saldo, Expense Cap, maupun Expected Income
# - Confirm: menjadi transaksi biasa (VSOURCE = RECUR) atau transfer; tanggal & nominal bisa disesuaikan
# - Skip: bulan itu tidak terjadi. Undo: membatalkan Confirm (transaksi/transfer di-VOID)
# =========================
import calendar
from datetime import date, timedelta

from pymongo.errors import DuplicateKeyError

from core.audit import write_audit
from core.money import MoneyError, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services.period import period_service as prd
from services.wallet import wallet_source as ws
from services.transaction import transaction_service as trx
from services.transaction import transfer_service as trf
from services.recurring.recurring_template import describe, is_due_month, sCOL_C, sCOL_R, sCOL_W
from services.transaction.txn_common import TxnError, clean_reason

sCOL_I = "MYFFAFIN_TXNRECURS"
sCOL_T = "MYFFAFIN_TXNTRANS"


# =========================
# PEMBUATAN ITEM (PROCMYFFAFINGENRECUR)
# =========================
def _date_in_period(pStart: date, pEnd: date, pDay: int) -> date | None:
    """Tanggal ke-pDay (29-31 = tanggal terakhir bulan) yang jatuh di dalam periode."""
    for nY, nM in ((pStart.year, pStart.month), ((pStart + timedelta(days=32)).year, (pStart + timedelta(days=32)).month)):
        dCand = date(nY, nM, min(pDay, calendar.monthrange(nY, nM)[1]))
        if pStart <= dCand <= pEnd:
            return dCand
    return None


def generate_items(pDb, pUserId: int | None = None) -> int:
    """Buat item PENDING untuk periode berjalan (dan periode terbuka sebelumnya sejak go-live) per template aktif."""
    vG = prd.get_global_config(pDb)
    if not vG.get("DGOLIVE"):
        return 0
    vCur = prd.current_period(pDb)
    sOldest = prd.oldest_open_code(pDb)
    aPeriods = list(pDb[prd.sCOL_PERIODS].find({
        "VPERIODCD": {"$gte": sOldest, "$lte": vCur["VPERIODCD"]}, "VSTATUS": "OPEN", "DEND": {"$gte": vG["DGOLIVE"]}}))
    vFilter = {"BACTIVE": "Y"}
    if pUserId:
        vFilter["IUSERID"] = pUserId
    nNew = 0
    aTemplates = list(pDb[sCOL_R].find(vFilter))
    if not aTemplates or not aPeriods:
        return 0
    # Item yang sudah ada dibaca sekali (sebelumnya 1 query per template per periode)
    vHave = {(v["IRECURID"], v["VPERIODCD"]) for v in pDb[sCOL_I].find(
        {"IRECURID": {"$in": [r["IRECURID"] for r in aTemplates]},
         "VPERIODCD": {"$in": [p["VPERIODCD"] for p in aPeriods]}}, {"IRECURID": 1, "VPERIODCD": 1})}
    for vR in aTemplates:
        for vP in aPeriods:
            dStart, dEnd = wib_date(vP["DSTART"]), wib_date(vP["DEND"])
            dDue = _date_in_period(dStart, dEnd, vR["IDAYOFMO"])
            if not dDue or dDue < wib_date(vR["DSTART"]) or dDue < wib_date(vG["DGOLIVE"]):
                continue
            if vR.get("DEND") and dDue > wib_date(vR["DEND"]):
                continue
            if not is_due_month(vR, dDue):  # tiap N bulan: bulan lain dilewati
                continue
            if (vR["IRECURID"], vP["VPERIODCD"]) in vHave:
                continue
            try:
                pDb[sCOL_I].insert_one({
                    "IRECITID": next_seq(pDb, "SE_TXNRECURS"), "IRECURID": vR["IRECURID"], "IUSERID": vR["IUSERID"],
                    "VPERIODCD": vP["VPERIODCD"], "DDUEDATE": wib_start(dDue), "MPLANAMT": vR["MAMOUNT"],
                    "MACTUALAMT": None, "VSTATUS": "PENDING", "ITRANSID": None, "ITRFID": None, "VNOTE": None,
                    "DCREATED": now_utc(), "DUPDATED": now_utc(),
                })
                nNew += 1
            except DuplicateKeyError:
                pass  # dibuat bersamaan oleh proses lain
    return nNew


# =========================
# DAFTAR "TO CONFIRM"
# =========================
def _last_actual(pDb, pRecurId: int, pBeforeCode: str):
    vLast = pDb[sCOL_I].find_one({"IRECURID": pRecurId, "VSTATUS": "CONFIRMED", "VPERIODCD": {"$lt": pBeforeCode}},
                                 sort=[("VPERIODCD", -1)])
    return vLast["MACTUALAMT"] if vLast else None


def list_items(pDb, pUser: dict, pPeriod: str | None) -> dict:
    generate_items(pDb, pUser["IUSERID"])
    sPeriod = pPeriod or prd.current_period(pDb)["VPERIODCD"]
    vTpl = {v["IRECURID"]: v for v in pDb[sCOL_R].find({"IUSERID": pUser["IUSERID"]})}
    vWallets = {v["IWALLETID"]: v for v in pDb[sCOL_W].find()}
    vCats = {v["ICATID"]: v for v in pDb[sCOL_C].find()}
    dToday = today_wib()
    aOut = []
    for v in pDb[sCOL_I].find({"IUSERID": pUser["IUSERID"], "VPERIODCD": sPeriod}).sort("DDUEDATE", 1):
        vR = vTpl.get(v["IRECURID"])
        if not vR:
            continue
        vSuggest = _last_actual(pDb, v["IRECURID"], sPeriod) if vR["VMODE"] == "ADJUSTMENT" else None
        dDue = wib_date(v["DDUEDATE"])
        aOut.append({
            "ItemId": v["IRECITID"], "RecurringId": vR["IRECURID"], "Name": describe(pDb, vR, vWallets, vCats),
            "Type": vR["VTRANSTYPE"], "TrfType": vR.get("VTRFTYPE"), "Mode": vR["VMODE"],
            "DueDate": dDue.isoformat(), "IsDue": dDue <= dToday,
            "PlanAmount": out(v["MPLANAMT"]),
            "SuggestedAmount": out(vSuggest if vSuggest is not None else v["MPLANAMT"]),
            "ActualAmount": out(v["MACTUALAMT"]) if v.get("MACTUALAMT") is not None else None,
            "Wallet": vWallets.get(vR["IWALLETID"], {}).get("VWALLETNM"),
            "ToWallet": vWallets.get(vR.get("ITOWLT"), {}).get("VWALLETNM"),
            "Status": v["VSTATUS"], "Note": v.get("VNOTE"),
        })
    nPending = sum(1 for x in aOut if x["Status"] == "PENDING" and x["IsDue"])
    return {"Period": sPeriod, "Items": aOut, "DueCount": nPending}


# =========================
# CONFIRM / SKIP / UNDO
# =========================
def _own_item(pDb, pUser: dict, pItemId: int) -> tuple[dict, dict]:
    vI = pDb[sCOL_I].find_one({"IRECITID": pItemId})
    if not vI:
        raise TxnError(404, "Item not found")
    if vI["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only change your own recurring items")
    try:
        prd.assert_code_writable(pDb, vI["VPERIODCD"])
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None
    return vI, pDb[sCOL_R].find_one({"IRECURID": vI["IRECURID"]})


def confirm_item(pDb, pUser: dict, pItemId: int, pIn: dict, pTxn) -> dict:
    vI, vR = _own_item(pDb, pUser, pItemId)
    if vI["VSTATUS"] != "PENDING":
        raise TxnError(409, "Item is already confirmed or skipped")
    if vR["VMODE"] == "FLAT" and pIn.get("amount") in (None, ""):
        dAmount = to_dec(vR["MAMOUNT"])
    else:
        try:
            dAmount = parse_amount(pIn.get("amount"), "Amount")
        except MoneyError as vErr:
            raise TxnError(422, str(vErr)) from None
    if dAmount <= 0:
        raise TxnError(422, "Amount must be greater than 0")
    sDate = str(pIn.get("date") or min(wib_date(vI["DDUEDATE"]), today_wib()).isoformat())

    if vR["VTRANSTYPE"] == "TRANSFER":
        vRes = trf.create(pDb, pUser, {"type": vR["VTRFTYPE"], "date": sDate, "fromWalletId": vR["IWALLETID"],
                                       "toWalletId": vR["ITOWLT"], "amount": str(dAmount), "fee": "0",
                                       "note": vR.get("VNOTE")}, pTxn)
        pDb[trf.sCOL].update_one({"ITRFID": vRes["TransferId"]}, {"$set": {"IRECITID": pItemId}})
        vSet, aWarn = {"ITRFID": vRes["TransferId"]}, vRes["Warnings"]
    else:
        vFields, vW, vCat = trx._clean(pDb, pUser, {"type": vR["VTRANSTYPE"], "date": sDate, "walletId": vR["IWALLETID"],
                                              "categoryId": vR["ICATID"], "amount": str(dAmount),
                                              "note": vR.get("VNOTE")})
        if vR["VTRANSTYPE"] == "EXPENSE":
            ws.assert_enough(pDb, vW, dAmount)
            ws.assert_savings_expense(pDb, vW, vCat, dAmount)
        dNow = now_utc()
        iTransId = next_seq(pDb, "SE_TXNTRANS")
        pDb[sCOL_T].insert_one(dict(vFields, ITRANSID=iTransId, IUSERID=pUser["IUSERID"], VSOURCE="RECUR",
                                    ISCHEDID=None, ITRFID=None, IRECITID=pItemId, ISPLITID=None, VSTATUS="ACTIVE",
                                    VVOIDRSN=None, ICREATEDBY=pUser["IUSERID"], DCREATED=dNow, DUPDATED=dNow))
        vSet, aWarn = {"ITRANSID": iTransId}, trx._warnings(pDb, vW)

    pDb[sCOL_I].update_one({"IRECITID": pItemId}, {"$set": dict(
        vSet, VSTATUS="CONFIRMED", MACTUALAMT=to_d128(dAmount), DUPDATED=now_utc())})
    write_audit(pDb, pUser["IUSERID"], "RECUR_CONFIRMED", "RECURITEM", pItemId,
                {"Amount": str(dAmount), "Plan": str(to_dec(vI["MPLANAMT"])), "Date": sDate})
    return {"Warnings": aWarn}


def skip_item(pDb, pUser: dict, pItemId: int, pNote: str | None) -> None:
    vI, _ = _own_item(pDb, pUser, pItemId)
    if vI["VSTATUS"] != "PENDING":
        raise TxnError(409, "Only pending items can be skipped")
    sNote = " ".join(str(pNote or "").split())[:200] or None
    pDb[sCOL_I].update_one({"IRECITID": pItemId}, {"$set": {"VSTATUS": "SKIPPED", "VNOTE": sNote,
                                                              "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "RECUR_SKIPPED", "RECURITEM", pItemId, {"Note": sNote})


def unskip_item(pDb, pUser: dict, pItemId: int) -> None:
    vI, _ = _own_item(pDb, pUser, pItemId)
    if vI["VSTATUS"] != "SKIPPED":
        raise TxnError(409, "Item is not skipped")
    pDb[sCOL_I].update_one({"IRECITID": pItemId}, {"$set": {"VSTATUS": "PENDING", "VNOTE": None,
                                                              "DUPDATED": now_utc()}})


def undo_confirm(pDb, pUser: dict, pItemId: int, pReason: str, pTxn) -> None:
    """Batalkan Confirm: transaksi/transfer yang terbentuk di-VOID, item kembali PENDING."""
    vI, _ = _own_item(pDb, pUser, pItemId)
    if vI["VSTATUS"] != "CONFIRMED":
        raise TxnError(409, "Item is not confirmed")
    sReason = clean_reason(pReason)
    if vI.get("ITRFID"):
        trf.void(pDb, pUser, vI["ITRFID"], f"Recurring undo: {sReason}", pTxn)
    elif vI.get("ITRANSID"):
        vT = pDb[sCOL_T].find_one({"ITRANSID": vI["ITRANSID"]})
        if vT and vT["VSTATUS"] == "ACTIVE":
            try:
                prd.assert_date_writable(pDb, wib_date(vT["DTRANSDT"]))
            except prd.PeriodError as vErr:
                raise TxnError(vErr.nHttp, vErr.sMessage) from None
            pDb[sCOL_T].update_one({"ITRANSID": vT["ITRANSID"]}, {"$set": {
                "VSTATUS": "VOID", "VVOIDRSN": f"Recurring undo: {sReason}", "IVOIDBY": pUser["IUSERID"],
                "DVOIDED": now_utc(), "DUPDATED": now_utc()}})
    pDb[sCOL_I].update_one({"IRECITID": pItemId}, {"$set": {
        "VSTATUS": "PENDING", "MACTUALAMT": None, "ITRANSID": None, "ITRFID": None, "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "RECUR_UNDONE", "RECURITEM", pItemId, {"Reason": sReason})
