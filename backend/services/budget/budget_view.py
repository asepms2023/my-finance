# =========================
# BUDGETS & EXPENSE CAP - tampilan halaman (/api/budgets)
# Personal: user mengelola rencananya sendiri; rencana pasangan hanya bisa dilihat.
# =========================
from decimal import ROUND_CEILING, Decimal

from core.money import out
from core.timeutil import wib_date
from services.budget import budget_service as bs
from services.period import period_service as prd
from services.goal.goal_service import min_save_this_period
from services.budget.plan_metrics import go_live_code
from services.transaction.txn_common import TxnError, partner_of


def budget_view(pDb, pUser: dict, pOwner: str, pCode: str | None) -> dict:
    sGoLive = go_live_code(pDb)
    vPartner = partner_of(pDb, pUser)
    vOwner = vPartner if pOwner == "partner" and vPartner else pUser
    bMine = vOwner["IUSERID"] == pUser["IUSERID"]
    sCur = prd.current_period(pDb)["VPERIODCD"]
    if not sGoLive:
        return {"GoLive": None, "Owner": "me" if bMine else "partner"}

    aEditable = bs.editable_codes(pDb)
    aCodes = list(aEditable)
    if sCur not in aCodes:
        aCodes.append(sCur)
    sCode = pCode or sCur
    if sCode not in aCodes:
        raise TxnError(404, f"Period {sCode} is not available here")
    vPeriods = {v["VPERIODCD"]: v for v in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$in": aCodes}})}

    vCap = bs.expense_cap(pDb, vOwner["IUSERID"], sCode)
    vShort = bs.income_short(vCap)
    vPlan = vCap.pop("Plan")
    dMinSave = min_save_this_period(pDb, vOwner["IUSERID"], sCur).quantize(Decimal(1), ROUND_CEILING)
    vP = vPeriods[sCode]
    return {
        "Owner": "me" if bMine else "partner",
        "OwnerName": vOwner.get("VDISPNAME") or vOwner["VUSERNAME"],
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "GoLive": sGoLive,
        "Period": sCode,
        "PeriodInfo": {"Label": vP["VLABEL"], "Start": wib_date(vP["DSTART"]).isoformat(),
                       "End": wib_date(vP["DEND"]).isoformat(), "IsCurrent": sCode == sCur, "IsFuture": sCode > sCur},
        "Periods": [{"Code": c, "Label": vPeriods[c]["VLABEL"], "IsCurrent": c == sCur, "IsFuture": c > sCur,
                     "Status": vPeriods[c]["VSTATUS"], "Start": wib_date(vPeriods[c]["DSTART"]).isoformat(),
                     "End": wib_date(vPeriods[c]["DEND"]).isoformat()} for c in sorted(aCodes) if c in vPeriods],
        "CanEdit": bMine and sCode in aEditable,
        "IncomeShort": vShort,
        "PenaltyOn": prd.get_global_config(pDb).get("BPENALTY") == "Y",
        "Plan": {"Saved": vPlan["Saved"], "ExpectedIncome": out(vPlan["ExpectedIncome"]),
                 "IncomeFrom": vPlan["IncomeFrom"], "PlannedPartner": out(vPlan["PlannedPartner"]),
                 "SavingsTarget": out(vPlan["SaveTarget"]) if vPlan["SaveTarget"] is not None else None,
                 "SaveOption": vPlan["SaveOption"], "CopiedFrom": vPlan.get("CopiedFrom")},
        "Cap": {k: out(v) if not isinstance(v, int) else v for k, v in vCap.items()},
        "Analyzer": bs.savings_options(pDb, vOwner["IUSERID"], sCode, dMinSave),
        "Categories": bs.category_rows(pDb, vOwner["IUSERID"], sCode, vPlan["Budgets"]),
    }
