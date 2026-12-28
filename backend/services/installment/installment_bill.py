# =========================
# INSTALLMENTS - tagihan: Confirm (PROCMYFFAFINPOSTBILL), Record Payment (PROCMYFFAFINRECORDPAY), Void
# =========================
from datetime import date
from decimal import Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date, wib_start
from services.period import period_service as prd
from services.wallet import wallet_source as ws
from services.transaction.txn_common import TxnError, check_date, clean_note, clean_reason
from services.wallet.wallet_service import wallet_balances
from services.installment.installment_common import (
    _assert_in_order,
    _golive,
    _pay_status,
    _refresh_contract_status,
    _sync_recognition,
    conf_amount,
    sCOL_I,
    sCOL_P,
    sCOL_S,
    sCOL_T,
    sCOL_W,
)


# =========================
# CONFIRM (PROCMYFFAFINPOSTBILL)
# =========================
def _own_schedule(pDb, pUser: dict, pSchedId: int) -> dict:
    vS = pDb[sCOL_S].find_one({"ISCHEDID": pSchedId})
    if not vS:
        raise TxnError(404, "Bill not found")
    if vS["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only change your own bills")
    if vS["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "This bill is cancelled")
    if vS.get("BHISTORIC") == "Y":
        raise TxnError(409, "This bill was paid before the start date (history)")
    return vS


def _post_bill(pDb, pUser: dict, pS: dict, pMode: str, pAmount: Decimal, pReason: str | None, pSession) -> int:
    vC = pDb[sCOL_I].find_one({"IINSTLID": pS["IINSTLID"]})
    dGoLive = _golive(pDb)
    dDue = wib_date(pS["DDUEDATE"])
    dTrans = max(dDue, dGoLive) if dGoLive else dDue
    dNow = now_utc()
    # Idempotensi: Debt Expense lama (bila ada) di-VOID dulu, lalu dibuat ulang
    pDb[sCOL_T].update_many({"ISCHEDID": pS["ISCHEDID"], "VSOURCE": {"$in": ["INSTALLMENT", "INSTALLPAY"]},
                             "VSTATUS": "ACTIVE"}, {"$set": {
        "VSTATUS": "VOID", "VVOIDRSN": "Bill re-confirmed", "IVOIDBY": pUser["IUSERID"], "DVOIDED": dNow}},
        session=pSession)
    iTransId = next_seq(pDb, "SE_TXNTRANS")
    pDb[sCOL_T].insert_one({
        "ITRANSID": iTransId, "DTRANSDT": wib_start(dTrans), "VPERIODCD": pS["VPERIODCD"],
        "IUSERID": pUser["IUSERID"], "IWALLETID": None, "ICATID": vC["ICATID"], "VTRANSTYPE": "EXPENSE",
        "MAMOUNT": to_d128(pAmount), "VNOTE": f"{vC['VPROVIDER']} {pS['ISEQNO']}/{vC['ITENOR']}",
        "VSOURCE": "INSTALLMENT", "ISCHEDID": pS["ISCHEDID"], "ITRFID": None, "IRECITID": None, "ISPLITID": None,
        "VSTATUS": "ACTIVE", "VVOIDRSN": None, "ICREATEDBY": pUser["IUSERID"], "DCREATED": dNow, "DUPDATED": dNow,
    }, session=pSession)
    pDb[sCOL_S].update_one({"ISCHEDID": pS["ISCHEDID"]}, {"$set": {
        "VMODE": pMode, "MACTUALAMT": to_d128(pAmount), "MCONFAMT": to_d128(pAmount),
        "MDIFFAMT": to_d128(pAmount - to_dec(pS["MBASEAMT"])), "VADJRSN": pReason, "VCONFSTAT": "CONFIRMED",
        "ITRANSID": iTransId, "ICONFBY": pUser["IUSERID"], "DCONFIRMED": dNow}}, session=pSession)
    _sync_recognition(pDb, pS["ISCHEDID"], pSession)
    return iTransId


def confirm_bill(pDb, pUser: dict, pSchedId: int, pIn: dict, pTxn) -> None:
    vS = _own_schedule(pDb, pUser, pSchedId)
    if to_dec(vS.get("MPAIDAMT")) > 0:
        raise TxnError(409, "This bill already has payments; void them first to change the amount")
    _assert_in_order(pDb, vS)
    try:
        prd.assert_code_writable(pDb, vS["VPERIODCD"])
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    sMode = str(pIn.get("mode") or vS["VMODE"]).upper()
    if sMode not in ("FLAT", "ADJUSTMENT"):
        raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")
    dBase = to_dec(vS["MBASEAMT"])
    if sMode == "FLAT":
        dAmount, sReason = dBase, None
    else:
        try:
            dAmount = parse_amount(pIn.get("actualAmount"), "Actual amount")
        except MoneyError as vErr:
            raise TxnError(422, str(vErr)) from None
        if dAmount <= 0:
            raise TxnError(422, "Actual amount must be greater than 0")
        sReason = " ".join(str(pIn.get("reason") or "").split()) or None
        if dAmount != dBase and not sReason:
            raise TxnError(422, "Reason is required when the amount differs from the base amount")
        if sReason and len(sReason) > 200:
            raise TxnError(422, "Reason is too long (max 200 characters)")

    pTxn(lambda pSession: _post_bill(pDb, pUser, vS, sMode, dAmount, sReason, pSession))
    write_audit(pDb, pUser["IUSERID"], "BILL_CONFIRMED", "SCHEDULE", pSchedId,
                {"Mode": sMode, "Amount": str(dAmount), "Base": str(dBase), "Reason": sReason})


# =========================
# UNDO CONFIRM - mengembalikan tagihan ke status belum dikonfirmasi
# Syarat: tagihan sendiri, sudah Confirmed, belum ada pembayaran, tagihan sesudahnya belum dikonfirmasi/dibayar,
# periode masih bisa diubah. Expense pengakuan tagihan di-VOID; kontrak tanpa aktivitas lain bisa dihapus lagi.
# =========================
def unconfirm_bill(pDb, pUser: dict, pSchedId: int, pReason, pTxn) -> None:
    vS = _own_schedule(pDb, pUser, pSchedId)
    sReason = clean_reason(pReason)
    if vS.get("VCONFSTAT") != "CONFIRMED":
        raise TxnError(409, "This bill is not confirmed")
    if to_dec(vS.get("MPAIDAMT")) > 0 or vS["VPAYSTAT"] != "UNPAID":
        raise TxnError(409, "This bill already has payments; void them first")
    vC = pDb[sCOL_I].find_one({"IINSTLID": vS["IINSTLID"]})
    if not vC or vC["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Installment is not active")
    vLater = pDb[sCOL_S].find_one({"IINSTLID": vS["IINSTLID"], "VSTATUS": "ACTIVE", "BHISTORIC": "N",
                                   "ISEQNO": {"$gt": vS["ISEQNO"]},
                                   "$or": [{"VCONFSTAT": "CONFIRMED"}, {"VPAYSTAT": {"$ne": "UNPAID"}}]},
                                  sort=[("ISEQNO", -1)])
    if vLater:
        raise TxnError(409, f"Undo bill {vLater['ISEQNO']}/{vC['ITENOR']} first (later bills are already confirmed)")
    try:
        prd.assert_code_writable(pDb, vS["VPERIODCD"])
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    def _do(pSession):
        dNow = now_utc()
        pDb[sCOL_T].update_many({"ISCHEDID": pSchedId, "VSOURCE": {"$in": ["INSTALLMENT", "INSTALLPAY"]},
                                 "VSTATUS": "ACTIVE"}, {"$set": {
            "VSTATUS": "VOID", "VVOIDRSN": "Bill confirmation undone", "IVOIDBY": pUser["IUSERID"],
            "DVOIDED": dNow}}, session=pSession)
        pDb[sCOL_S].update_one({"ISCHEDID": pSchedId}, {"$set": {
            "VMODE": vC["VDEFMODE"], "MACTUALAMT": None, "MCONFAMT": None, "MDIFFAMT": None, "VADJRSN": None,
            "VCONFSTAT": "PENDING", "ITRANSID": None, "ICONFBY": None, "DCONFIRMED": None}}, session=pSession)
        _sync_recognition(pDb, pSchedId, pSession)

    pTxn(_do)
    write_audit(pDb, pUser["IUSERID"], "BILL_UNCONFIRMED", "SCHEDULE", pSchedId,
                {"Amount": str(vS.get("MCONFAMT")), "Reason": sReason})


# =========================
# RECORD PAYMENT (PROCMYFFAFINRECORDPAY) & VOID PAYMENT
# =========================
def _recalc_paid(pDb, pSchedId: int, pSession=None) -> None:
    vS = pDb[sCOL_S].find_one({"ISCHEDID": pSchedId}, session=pSession)
    dPaid = sum((to_dec(v["MPAYAMT"]) for v in pDb[sCOL_P].find(
        {"ISCHEDID": pSchedId, "VSTATUS": "VALID"}, session=pSession)), dZERO)
    pDb[sCOL_S].update_one({"ISCHEDID": pSchedId}, {"$set": {
        "MPAIDAMT": to_d128(dPaid), "VPAYSTAT": _pay_status(dPaid, conf_amount(vS))}}, session=pSession)
    _sync_recognition(pDb, pSchedId, pSession)


def record_payment(pDb, pUser: dict, pSchedId: int, pIn: dict, pTxn) -> dict:
    vS = _own_schedule(pDb, pUser, pSchedId)
    _assert_in_order(pDb, vS)
    bAutoConfirm = False
    if vS["VCONFSTAT"] != "CONFIRMED":
        if vS["VMODE"] != "FLAT":
            raise TxnError(409, "Confirm the actual bill amount first (ADJUSTMENT)")
        try:
            prd.assert_code_writable(pDb, vS["VPERIODCD"])
        except prd.PeriodError as vErr:
            raise TxnError(vErr.nHttp, f"Cannot auto-confirm this bill: {vErr.sMessage}") from None
        bAutoConfirm = True

    vW = pDb[sCOL_W].find_one({"IWALLETID": int(pIn.get("walletId") or 0)})
    if not vW:
        raise TxnError(422, "Choose a wallet")
    if vW["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only pay from your own wallets")
    if vW["VSTATUS"] != "ACTIVE":
        raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    ws.assert_not_savings(vW)
    if vW["VWALLETTYP"] == "CREDIT":
        raise TxnError(422, "Pay installments from cash or bank / e-wallet")

    try:
        dAmount = parse_amount(pIn.get("amount"), "Amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dAmount <= 0:
        raise TxnError(422, "Amount must be greater than 0")
    dConf = to_dec(vS["MBASEAMT"]) if bAutoConfirm else to_dec(vS["MCONFAMT"])
    dLeft = dConf - to_dec(vS.get("MPAIDAMT"))
    if dAmount > dLeft:
        raise TxnError(422, f"Payment exceeds the remaining bill (Rp {out(dLeft):,})".replace(",", "."))

    try:
        dPay = date.fromisoformat(str(pIn.get("date")))
    except ValueError:
        raise TxnError(422, "Date is invalid") from None
    sPeriod = check_date(pDb, dPay, [vW])
    # saldo harus cukup; sisanya boleh dibayar dari dompet lain (satu pembayaran per dompet)
    aSrc = ws.sources(pDb, pUser, vW, dAmount, pIn.get("parts"), pAllowCredit=False)
    dNow = now_utc()
    aPays = [{"IPAYID": next_seq(pDb, "SE_TXNPAYMENTS"), "ISCHEDID": pSchedId, "IUSERID": pUser["IUSERID"],
              "IWALLETID": w["IWALLETID"], "MPAYAMT": to_d128(d), "DPAYDATE": wib_start(dPay),
              "VPERIODCD": sPeriod, "VNOTE": clean_note(pIn.get("note")), "VSTATUS": "VALID", "VVOIDRSN": None,
              "DCREATED": dNow, "DUPDATED": dNow} for w, d in aSrc]

    def work(pSession):
        if bAutoConfirm:
            _post_bill(pDb, pUser, vS, "FLAT", to_dec(vS["MBASEAMT"]), None, pSession)
        pDb[sCOL_P].insert_many(aPays, session=pSession)
        _recalc_paid(pDb, pSchedId, pSession)

    pTxn(work)
    _refresh_contract_status(pDb, vS["IINSTLID"])
    write_audit(pDb, pUser["IUSERID"], "BILL_PAID", "SCHEDULE", pSchedId,
                {"Amount": str(dAmount), "Wallet": vW["IWALLETID"], "AutoConfirm": bAutoConfirm,
                 "Parts": [[w["IWALLETID"], str(d)] for w, d in aSrc]})
    aWarn = []
    if wallet_balances(pDb, [vW])[vW["IWALLETID"]] < 0:
        aWarn.append(f"{vW['VWALLETNM']} balance is now negative. Check the amount.")
    return {"Warnings": aWarn, "AutoConfirmed": bAutoConfirm}


def void_payment(pDb, pUser: dict, pPayId: int, pReason: str, pTxn) -> None:
    vP = pDb[sCOL_P].find_one({"IPAYID": pPayId})
    if not vP:
        raise TxnError(404, "Payment not found")
    if vP["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only void your own payments")
    if vP["VSTATUS"] != "VALID":
        raise TxnError(409, "Payment is already void")
    pReason = clean_reason(pReason)
    try:
        prd.assert_date_writable(pDb, wib_date(vP["DPAYDATE"]))
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None

    def work(pSession):
        pDb[sCOL_P].update_one({"IPAYID": pPayId}, {"$set": {
            "VSTATUS": "VOID", "VVOIDRSN": pReason, "DUPDATED": now_utc()}}, session=pSession)
        _recalc_paid(pDb, vP["ISCHEDID"], pSession)

    pTxn(work)
    vS = pDb[sCOL_S].find_one({"ISCHEDID": vP["ISCHEDID"]})
    _refresh_contract_status(pDb, vS["IINSTLID"])
    write_audit(pDb, pUser["IUSERID"], "PAYMENT_VOID", "PAYMENT", pPayId,
                {"Amount": str(to_dec(vP["MPAYAMT"])), "Reason": pReason})
