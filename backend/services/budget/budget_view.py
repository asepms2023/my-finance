# =========================
# BUDGETS & EXPENSE CAP - tampilan halaman (/api/budgets)
# Personal: user mengelola rencananya sendiri; rencana pasangan hanya bisa dilihat.
# =========================
from services.budget.budget_suggest import lumpy_due
from decimal import ROUND_CEILING, Decimal

from core.money import dZERO, out
from core.timeutil import wib_date
from services.budget import budget_service as bs
from services.budget.plan_metrics import go_live_code
from services.goal.goal_service import min_save_this_period
from services.period import period_service as prd
from services.transaction.txn_common import TxnError, partner_of
from core.par import run_all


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
    iOwner = vOwner["IUSERID"]
    # bacaan yang saling lepas dijalankan bersamaan (core/par.py); hasil sama dengan cara berurutan
    vR = run_all(pDb, {
        "periods": lambda: {v["VPERIODCD"]: v for v in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$in": aCodes}})},
        "cap": lambda: bs.expense_cap(pDb, iOwner, sCode),
        "min": lambda: min_save_this_period(pDb, iOwner, sCur).quantize(Decimal(1), ROUND_CEILING),
        "lumpy": lambda: lumpy_due(pDb, iOwner, sCode),
        "cfg": lambda: prd.get_global_config(pDb),
    })
    vPeriods, vCap, dMinSave = vR["periods"], vR["cap"], vR["min"]
    vShort = bs.income_short(vCap)
    vPlan = vCap.pop("Plan")
    vR2 = run_all(pDb, {
        "an": lambda: bs.savings_options(pDb, iOwner, sCode, dMinSave),
        "hint": lambda: _setoran_hint(pDb, iOwner, sCode, sCur, vPlan),
        "cats": lambda: bs.category_rows(pDb, iOwner, sCode, vPlan["Budgets"]),
    })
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
        "PenaltyOn": vR["cfg"].get("BPENALTY") == "Y",
        "Plan": {"Saved": vPlan["Saved"], "ExpectedIncome": out(vPlan["ExpectedIncome"]),
                 "IncomeFrom": vPlan["IncomeFrom"], "PlannedPartner": out(vPlan["PlannedPartner"]),
                 "SavingsTarget": out(vPlan["SaveTarget"]) if vPlan["SaveTarget"] is not None else None,
                 "SaveOption": vPlan["SaveOption"], "CopiedFrom": vPlan.get("CopiedFrom")},
        "Cap": {k: out(v) if not isinstance(v, int) else v for k, v in vCap.items()},
        "Analyzer": vR2["an"],
        "SetoranHint": vR2["hint"],
        "Categories": vR2["cats"],
        # tagihan berulang tiap N bulan yang jatuh tempo periode ini (dibayar penuh dari batas belanja periode ini)
        "LumpyDue": [dict(d, Amount=out(d["Amount"])) for d in vR["lumpy"]],
    }


def _setoran_hint(pDb, pUserId: int, sCode: str, sCur: str, vPlan: dict) -> dict | None:
    """Rencana dana tab Setoran (bagian saya) periode berjalan lebih besar dari target setor rencana Budgets:
    tampilkan saran + tombol Samakan. Target tidak pernah diubah otomatis (Cap baru berubah setelah diklik).
    Usulan = bagian saya dari rencana Setoran + kebutuhan goal lain yang tidak punya rencana Setoran."""
    from services.goal.goal_setoran import my_plan_part  # hindari import melingkar
    if sCode != sCur:
        return None
    vP = my_plan_part(pDb, pUserId, sCur)
    if vP["Part"] <= 0:
        return None
    dOthers = min_save_this_period(pDb, pUserId, sCur, {g["GoalId"] for g in vP["Goals"]}).quantize(Decimal(1))
    dSuggest = vP["Part"] + dOthers
    dTarget = vPlan["SaveTarget"] or dZERO
    if dSuggest <= dTarget:
        return None
    return {"Part": out(vP["Part"]), "Others": out(dOthers), "Suggest": out(dSuggest), "Target": out(dTarget),
            "Goals": vP["Goals"]}

