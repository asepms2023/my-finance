# =========================
# SAVINGS GOALS - setor / tarik / void
# Uang goal selalu DISIMPAN di dompet tabungan (IHOLDWLT); goal = label atas uang di dompet itu.
# - Setor (IN): transfer dompet asal (IWALLETID) -> dompet tabungan (IHOLDWLT). Asal != tujuan.
# - Tarik (OUT) dari dompet tabungan yang memegang uang goal ini (milik user sendiri), 3 cara (VOUTMODE):
#     MOVE  : transfer ke dompet lain (IWALLETID); expense dicatat sendiri nanti dari dompet tujuan
#     SPENT : langsung dibelanjakan dari dompet tabungan -> expense otomatis (VSOURCE GOALSPEND, ITRANSID)
#     KEEP  : label dilepas, uang tetap di dompet tabungan (saldo dompet tidak berubah)
# - Setor/tarik bukan income/expense; hanya SPENT yang menjadi expense ("funded by savings").
# =========================
from datetime import date

from core.audit import write_audit
from core.money import MoneyError, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date, wib_start
from services.period import period_service as prd
from services.goal.goal_service import assert_can_edit, goal_balances, sCOL_G, sCOL_X
from services.transaction.txn_common import TxnError, check_date, clean_note, clean_reason
from services.wallet.wallet_service import reserved_by_wallet, wallet_balances

sCOL_W = "MYFFAFIN_MSTWALLETS"
sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_C = "MYFFAFIN_MSTCATEGRS"
aOUT_MODES = ("MOVE", "SPENT", "KEEP")


def _rp(pAmount) -> str:
    return "Rp " + f"{out(pAmount):,}".replace(",", ".")


def _own_cash_wallet(pDb, pUser: dict, pWalletId, pLabel: str) -> dict:
    vW = pDb[sCOL_W].find_one({"IWALLETID": int(pWalletId or 0)})
    if not vW or vW["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(422, f"Choose one of your wallets ({pLabel})")
    if vW["VSTATUS"] != "ACTIVE":
        raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    if vW["VWALLETTYP"] == "CREDIT":
        raise TxnError(422, "Use cash or bank / e-wallet for savings")
    return vW


def free_balance(pDb, pW: dict) -> object:
    """Saldo dompet yang belum diberi label goal."""
    iId = pW["IWALLETID"]
    return wallet_balances(pDb, [pW])[iId] - reserved_by_wallet(pDb, [iId])[iId]


def move(pDb, pUser: dict, pGoalId: int, pDirection: str, pIn: dict) -> dict:
    vGoal = assert_can_edit(pDb[sCOL_G].find_one({"IGOALID": pGoalId}), pUser)
    if vGoal["VSTATUS"] == "CANCELLED":
        raise TxnError(409, "This goal is cancelled")
    try:
        dAmount = parse_amount(pIn.get("amount"), "Amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dAmount <= 0:
        raise TxnError(422, "Amount must be greater than 0")
    try:
        dDate = date.fromisoformat(str(pIn.get("date")))
    except ValueError:
        raise TxnError(422, "Date is invalid") from None

    sMode, iTransId, iOther = None, None, None
    if pDirection == "IN":
        vFrom = _own_cash_wallet(pDb, pUser, pIn.get("walletId"), "from")
        vHold = _own_cash_wallet(pDb, pUser, pIn.get("toWalletId"), "keep the savings in")
        if vFrom["IWALLETID"] == vHold["IWALLETID"]:
            raise TxnError(422, "Choose a different wallet to keep the savings in")
        dFree = free_balance(pDb, vFrom)
        if dAmount > dFree:
            raise TxnError(422, f"{vFrom['VWALLETNM']} only has {_rp(max(dFree, 0))} free "
                                "(not kept for other goals). Deposit at most that amount.")
        aW = [vFrom, vHold]
        iOther = vFrom["IWALLETID"]
    else:
        sMode = str(pIn.get("mode") or "").upper()
        if sMode not in aOUT_MODES:
            raise TxnError(422, "Choose what happens to the money (move, spent, or keep)")
        vHold = _own_cash_wallet(pDb, pUser, pIn.get("walletId"), "take from")
        dHeld = reserved_by_wallet(pDb, [vHold["IWALLETID"]], pGoalId)[vHold["IWALLETID"]]
        if dHeld <= 0:
            raise TxnError(422, f"This goal has no money kept in {vHold['VWALLETNM']}")
        if dAmount > dHeld:
            raise TxnError(422, f"Only {_rp(dHeld)} of this goal is kept in {vHold['VWALLETNM']}")
        aW = [vHold]
        if sMode == "MOVE":
            vTo = _own_cash_wallet(pDb, pUser, pIn.get("toWalletId"), "to")
            if vTo["IWALLETID"] == vHold["IWALLETID"]:
                raise TxnError(422, "Choose a different wallet, or pick 'Keep in this wallet'")
            aW.append(vTo)
            iOther = vTo["IWALLETID"]
        elif sMode == "SPENT":
            vCat = pDb[sCOL_C].find_one({"ICATID": int(pIn.get("categoryId") or 0), "BACTIVE": "Y"})
            if not vCat or vCat["VCATTYPE"] != "EXPENSE":
                raise TxnError(422, "Choose an expense category")
            from services.goal.goal_items import check_link
            vLink = check_link(pDb, pUser, pIn.get("goalItemId"))
            if vLink and vLink["IGOALID"] != pGoalId:
                raise TxnError(422, "That pos / item belongs to another goal")
    sPeriod = check_date(pDb, dDate, aW)

    dNow = now_utc()
    iId = next_seq(pDb, "SE_TXNGOALTRXS")
    sNote = clean_note(pIn.get("note"))
    if sMode == "SPENT":
        iTransId = next_seq(pDb, "SE_TXNTRANS")
        pDb[sCOL_T].insert_one({
            "ITRANSID": iTransId, "DTRANSDT": wib_start(dDate), "VPERIODCD": sPeriod, "IUSERID": pUser["IUSERID"],
            "IWALLETID": vHold["IWALLETID"], "ICATID": vCat["ICATID"], "VTRANSTYPE": "EXPENSE",
            "MAMOUNT": to_d128(dAmount), "VNOTE": sNote or f"From savings: {vGoal['VGOALNM']}", "VSOURCE": "GOALSPEND",
            "IGLTRXID": iId, "ISCHEDID": None, "ITRFID": None, "IRECITID": None, "ISPLITID": None,
            "IGITEMID": (vLink or {}).get("IGITEMID"), "IGOALID": (vLink or {}).get("IGOALID"),
            "VSTATUS": "ACTIVE", "VVOIDRSN": None, "ICREATEDBY": pUser["IUSERID"], "DCREATED": dNow, "DUPDATED": dNow})
    pDb[sCOL_X].insert_one({
        "IGLTRXID": iId, "IGOALID": pGoalId, "IUSERID": pUser["IUSERID"], "IWALLETID": iOther,
        "IHOLDWLT": vHold["IWALLETID"], "VOUTMODE": sMode, "ITRANSID": iTransId,
        "VDIRECTION": pDirection, "MAMOUNT": to_d128(dAmount), "DTRXDATE": wib_start(dDate), "VPERIODCD": sPeriod,
        "VNOTE": sNote, "BHISTORIC": "N", "VSTATUS": "ACTIVE", "VVOIDRSN": None, "DCREATED": dNow, "DUPDATED": dNow})
    write_audit(pDb, pUser["IUSERID"], "GOAL_DEPOSIT" if pDirection == "IN" else f"GOAL_WITHDRAW_{sMode}", "GOAL",
                pGoalId, {"Amount": str(dAmount), "Hold": vHold["IWALLETID"], "Other": iOther, "Trans": iTransId})
    return {"Warnings": []}


def void_trx(pDb, pUser: dict, pTrxId: int, pReason: str) -> None:
    vX = pDb[sCOL_X].find_one({"IGLTRXID": pTrxId})
    if not vX:
        raise TxnError(404, "Entry not found")
    if vX["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only void your own deposits / withdrawals")
    if vX["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "Entry is already void")
    vGoal = pDb[sCOL_G].find_one({"IGOALID": vX["IGOALID"]}, {"VSTATUS": 1})
    if vGoal and vGoal.get("VSTATUS") == "CANCELLED":
        raise TxnError(409, "This goal is cancelled. Reactivate it first.")
    sReason = clean_reason(pReason)
    if vX.get("BHISTORIC") == "Y":
        if prd.get_global_config(pDb).get("BSETUPDONE") == "Y":
            raise TxnError(409, "The balance before the start date is locked after Finish Setup")
    else:
        try:
            prd.assert_date_writable(pDb, wib_date(vX["DTRXDATE"]))
        except prd.PeriodError as vErr:
            raise TxnError(vErr.nHttp, vErr.sMessage) from None
    if vX["VDIRECTION"] == "IN":
        # Membatalkan setoran tidak boleh membuat uang goal di dompet itu (atau saldo goal) minus
        dAmt = to_dec(vX["MAMOUNT"])
        if vX.get("IHOLDWLT"):
            dHeld = reserved_by_wallet(pDb, [vX["IHOLDWLT"]], vX["IGOALID"])[vX["IHOLDWLT"]]
            bBad = dHeld - dAmt < 0
        else:
            bBad = goal_balances(pDb, [vX["IGOALID"]])[vX["IGOALID"]] - dAmt < 0
        if bBad:
            raise TxnError(409, "Void the later withdrawal first (goal money in this wallet would become negative)")

    dNow = now_utc()
    pDb[sCOL_X].update_one({"IGLTRXID": pTrxId}, {"$set": {"VSTATUS": "VOID", "VVOIDRSN": sReason, "DUPDATED": dNow}})
    if vX.get("ITRANSID"):
        pDb[sCOL_T].update_one({"ITRANSID": vX["ITRANSID"], "VSTATUS": "ACTIVE"}, {"$set": {
            "VSTATUS": "VOID", "VVOIDRSN": f"Savings withdrawal voided: {sReason}", "IVOIDBY": pUser["IUSERID"],
            "DVOIDED": dNow, "DUPDATED": dNow}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_TRX_VOID", "GOAL", vX["IGOALID"],
                {"Amount": str(to_dec(vX["MAMOUNT"])), "Direction": vX["VDIRECTION"], "Reason": sReason})
