# =========================
# MOVE LEFTOVER - sisa jatah belanja periode lalu (Expense Cap − belanja rutin, periode yang sudah selesai)
# Dibagi dengan persentase: sebagian disetor ke goal (dibagi otomatis menurut urgensi, goal_alloc.py) dan sebagian
# ditambahkan ke jatah belanja periode ini (MCARRYIN di Plan, menambah Expense Cap). Sisa yang tidak dibagi
# tetap di dompet. Bisa dilakukan beberapa kali selama masih ada sisa (Available).
# Syarat: periode ini = periode berjalan, Plan periode ini sudah disimpan, periode lalu sudah selesai & sejak go-live.
# Pengaman: total setoran tidak boleh melebihi free cash.
# =========================
from decimal import Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.timeutil import now_utc, today_wib, wib_date
from services.advisor.advisor_service import money_now
from services.budget import budget_service as bs
from services.budget.plan_metrics import go_live_code
from services.goal import goal_alloc as ga
from services.period import period_service as prd
from services.transaction.txn_common import TxnError


def _prev_numbers(pDb, pUserId: int, sPrev: str) -> tuple[Decimal, Decimal]:
    """(Cap, belanja rutin) periode lalu: snapshot Period Closing jika sudah ditutup, selain itu hitung langsung."""
    vSnap = pDb["MYFFAFIN_HISSNAPS"].find_one({"IUSERID": pUserId, "VPERIODCD": sPrev, "BHISTORIC": {"$ne": "Y"}})
    if vSnap and vSnap.get("MEXPCAP") is not None:
        return to_dec(vSnap["MEXPCAP"]), to_dec(vSnap.get("MROUTEXP"))
    c = bs.expense_cap(pDb, pUserId, sPrev)
    return c["Cap"], c["RoutineExpense"] + c["GoalOver"]


def leftover_info(pDb, pUser: dict, pCode: str) -> dict:
    iMe = pUser["IUSERID"]
    vCur = prd.current_period(pDb)
    sPrev = prd.add_months(pCode, -1)
    vPrev = prd.period_by_code(pDb, sPrev)
    sGo = go_live_code(pDb)
    vBase = {"Code": pCode, "From": sPrev, "FromLabel": vPrev["VLABEL"] if vPrev else None}
    if pCode != vCur["VPERIODCD"] or not vPrev or not sGo or sPrev < sGo or wib_date(vPrev["DEND"]) >= today_wib():
        return {**vBase, "Status": "NOT_AVAILABLE", "Available": 0}
    dCap, dSpent = _prev_numbers(pDb, iMe, sPrev)
    dLeft = max(dZERO, dCap - dSpent)
    vDoc = bs._plan_doc(pDb, iMe, pCode)
    dSaved = to_dec((vDoc or {}).get("MLEFTSAVE"))
    dCarried = to_dec((vDoc or {}).get("MCARRYIN"))
    dAvail = max(dZERO, dLeft - dSaved - dCarried)
    return {**vBase, "Status": "OK" if vDoc else "PLAN_NOT_SAVED", "Cap": out(dCap), "Spent": out(dSpent),
            "Leftover": out(dLeft), "Saved": out(dSaved), "Carried": out(dCarried), "Available": out(dAvail),
            "FreeCash": out(money_now(pDb, pUser)["FreeCash"]),
            # kekurangan yang benar-benar diambil dari periode ini (tanpa target tabungan yang tidak disetor)
            "Penalty": out(bs.expense_cap(pDb, iMe, pCode)["Penalty"])}


def apply_leftover(pDb, pUser: dict, pCode: str, pIn: dict) -> dict:
    vInfo = leftover_info(pDb, pUser, pCode)
    if vInfo["Status"] == "NOT_AVAILABLE":
        raise TxnError(409, "Leftover can only be moved in the current period, after last period has ended")
    if vInfo["Status"] == "PLAN_NOT_SAVED":
        raise TxnError(409, "Save this period's plan first")
    try:
        dCarry = parse_amount(pIn.get("carry") or 0, "Amount for spending")
        aItems = [(it, parse_amount(it.get("amount") or 0, "Amount")) for it in pIn.get("items") or []]
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    dSave = sum((d for _, d in aItems), dZERO)
    if dCarry < 0 or dSave < 0 or dCarry + dSave <= 0:
        raise TxnError(422, "Enter an amount to save or to add to this period's spending")
    dAvail = to_dec(vInfo["Available"])
    if dCarry + dSave > dAvail:
        raise TxnError(422, f"Only Rp {out(dAvail):,} of last period's leftover is still available".replace(",", "."))
    if dSave > to_dec(vInfo["FreeCash"]):
        raise TxnError(422, "The amount to save is more than your free cash right now")
    if dSave > 0:
        ga.deposit_many(pDb, pUser, [it for it, d in aItems if d > 0], pIn.get("fromWalletId"),
                        pIn.get("toWalletId"), f"Leftover from {vInfo['FromLabel']}")
    vDoc = bs._plan_doc(pDb, pUser["IUSERID"], pCode)
    pDb[bs.sCOL_PLAN].update_one({"IPLANID": vDoc["IPLANID"]}, {"$set": {
        "MCARRYIN": to_d128(to_dec(vDoc.get("MCARRYIN")) + dCarry),
        "MLEFTSAVE": to_d128(to_dec(vDoc.get("MLEFTSAVE")) + dSave), "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "LEFTOVER_MOVED", "PLAN", vDoc["IPLANID"],
                {"Period": pCode, "From": vInfo["From"], "Saved": str(dSave), "Carried": str(dCarry)})
    return {"Saved": out(dSave), "Carried": out(dCarry)}
