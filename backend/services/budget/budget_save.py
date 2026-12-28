# =========================
# BUDGET - simpan rencana & anggaran kategori, baris kategori di halaman Budgets
# Dipecah dari budget_service.py (< 350 baris per file)
# =========================
from datetime import timedelta
from decimal import Decimal
from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date
from services.budget.plan_metrics import go_live_code, goal_by_category, routine_by_category
from services.period import period_service as prd
from services.transaction.txn_common import TxnError
from services.budget.budget_service import expense_cap, plan_values, sCOL_C, sCOL_PLAN, vOPTIONS


# =========================
# SIMPAN
# =========================
def editable_codes(pDb) -> list[str]:
    """Periode yang rencananya boleh diubah: sejak go-live & dalam jendela koreksi, s.d. periode depan."""
    vCur = prd.current_period(pDb)
    sCur = vCur["VPERIODCD"]
    sNext = prd.ensure_period(pDb, wib_date(vCur["DEND"]) + timedelta(days=1))["VPERIODCD"]
    sFrom = max(prd.oldest_open_code(pDb), go_live_code(pDb) or sCur)
    aOut = []
    for vP in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$gte": sFrom, "$lte": sNext}, "VSTATUS": "OPEN"}):
        aOut.append(vP["VPERIODCD"])
    return sorted(aOut)


def _assert_editable(pDb, pCode: str) -> None:
    if not go_live_code(pDb):
        raise TxnError(409, "Set the start date first (Users & Settings → Initial Setup)")
    aCodes = editable_codes(pDb)
    if pCode not in aCodes:
        if aCodes and pCode > aCodes[-1]:
            raise TxnError(409, "You can plan up to the next period only")
        raise TxnError(409, f"The plan for {pCode} can no longer be changed")


def _amount(pValue, pLabel: str, pAllowNeg: bool = False) -> Decimal:
    try:
        return parse_amount(pValue if pValue not in (None, "") else 0, pLabel, pAllowNeg)
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None


def _upsert(pDb, pUserId: int, pCode: str, pSet: dict) -> None:
    dNow = now_utc()
    vOld = pDb[sCOL_PLAN].find_one({"IUSERID": pUserId, "VPERIODCD": pCode})
    if vOld:
        pDb[sCOL_PLAN].update_one({"IPLANID": vOld["IPLANID"]}, {"$set": dict(pSet, DUPDATED=dNow)})
        return
    vDef = plan_values(pDb, pUserId, pCode)
    vDoc = {"IPLANID": next_seq(pDb, "SE_TXNPLANS"), "IUSERID": pUserId, "VPERIODCD": pCode,
            "MEXPINCOME": to_d128(vDef["ExpectedIncome"]), "MPLANTRF": to_d128(vDef["PlannedPartner"]),
            "MSAVETGT": to_d128(vDef["SaveTarget"]) if vDef["SaveTarget"] is not None else None,
            "VSAVEOPT": vDef["SaveOption"],
            "ABUDGETS": [{"ICATID": k, "MBUDGET": to_d128(v)} for k, v in vDef["Budgets"].items()],
            "DCREATED": dNow, "DUPDATED": dNow}
    vDoc.update(pSet)
    pDb[sCOL_PLAN].insert_one(vDoc)


def save_plan(pDb, pUser: dict, pCode: str, pIn: dict) -> None:
    _assert_editable(pDb, pCode)
    dInc = _amount(pIn.get("expectedIncome"), "Expected income")
    dTrf = _amount(pIn.get("plannedPartner"), "Planned partner transfer", True)
    sOpt = str(pIn.get("saveOption") or "CUSTOM").upper()
    if sOpt not in (*vOPTIONS, "CUSTOM"):
        raise TxnError(422, "Savings option is invalid")
    dSave = _amount(pIn.get("savingsTarget"), "Savings target")
    _upsert(pDb, pUser["IUSERID"], pCode, {"MEXPINCOME": to_d128(dInc), "MPLANTRF": to_d128(dTrf),
                                           "MSAVETGT": to_d128(dSave), "VSAVEOPT": sOpt})
    write_audit(pDb, pUser["IUSERID"], "PLAN_SAVED", "PLAN", None,
                {"Period": pCode, "Income": str(dInc), "Partner": str(dTrf), "Save": str(dSave), "Option": sOpt})


def save_budgets(pDb, pUser: dict, pCode: str, pRows: list[dict]) -> None:
    _assert_editable(pDb, pCode)
    vCats = {c["ICATID"]: c for c in pDb[sCOL_C].find({"VCATTYPE": "EXPENSE"})}
    aClean, dTotal = [], dZERO
    for vRow in pRows:
        iCat = int(vRow.get("categoryId") or 0)
        if iCat not in vCats:
            raise TxnError(422, "Budgets are for expense categories only")
        if vRow.get("amount") in (None, "", "0", 0):
            continue
        dAmt = _amount(vRow.get("amount"), vCats[iCat]["VCATNM"])
        aClean.append({"ICATID": iCat, "MBUDGET": to_d128(dAmt)})
        dTotal += dAmt
    vCap = expense_cap(pDb, pUser["IUSERID"], pCode)
    if dTotal > vCap["Cap"]:
        sOver = f"{out(dTotal - vCap['Cap']):,}".replace(",", ".")
        raise TxnError(422, f"Category budgets are Rp {sOver} over the spending limit. Lower some budgets first.")
    _upsert(pDb, pUser["IUSERID"], pCode, {"ABUDGETS": aClean})
    write_audit(pDb, pUser["IUSERID"], "BUDGET_SAVED", "PLAN", None, {"Period": pCode, "Total": str(dTotal)})


def category_rows(pDb, pUserId: int, pCode: str, pBudgets: dict) -> list[dict]:
    from services.budget.budget_suggest import suggestions  # hindari import melingkar
    vSpent = routine_by_category(pDb, pUserId, pCode)
    vForGoal = goal_by_category(pDb, pUserId, pCode)
    vSug = suggestions(pDb, pUserId, pCode, lambda k: plan_values(pDb, pUserId, k)["Budgets"])
    aOut = []
    for c in pDb[sCOL_C].find({"VCATTYPE": "EXPENSE"}).sort("VCATNM", 1):
        dB, dS = pBudgets.get(c["ICATID"]), vSpent.get(c["ICATID"], dZERO)
        if c.get("BACTIVE") != "Y" and dB is None and dS == 0 and not vForGoal.get(c["ICATID"]):
            continue
        g = vSug.get(c["ICATID"], {})
        aOut.append({"CategoryId": c["ICATID"], "Name": c["VCATNM"], "Budget": out(dB) if dB is not None else None,
                     "Spent": out(dS), "Left": out(dB - dS) if dB is not None else None,
                     "ForGoal": out(vForGoal[c["ICATID"]]) if vForGoal.get(c["ICATID"]) else None,
                     "Over": dB is not None and dS > dB, "Fixed": c.get("BFIXED") == "Y",
                     "Suggest": out(g["Suggest"]) if g.get("Suggest") is not None else None,
                     "SuggestFrom": g.get("From"), "Avg": out(g["Avg"].quantize(Decimal(1)))
                     if g.get("Avg") is not None else None, "Flag": g.get("Flag"),
                     "History": [{"Period": h["Period"], "Budget": out(h["Budget"]) if h["Budget"] is not None
                                  else None, "Actual": out(h["Actual"])} for h in g.get("History", [])]})
    return aOut
