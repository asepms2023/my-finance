# =========================
# ENDPOINT BUDGETS & EXPENSE CAP (/api/budgets)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.budget import budget_history as bh
from services.budget import budget_leftover as bl
from services.budget import budget_service as bs
from services.budget import budget_view as bv
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/budgets", tags=["budgets"])

tAmount = str | float | int | None


class PlanIn(BaseModel):
    expectedIncome: tAmount = None
    plannedPartner: tAmount = None
    savingsTarget: tAmount = None
    saveOption: str | None = Field(default=None, max_length=10)


class BudgetRow(BaseModel):
    categoryId: int
    amount: tAmount = None


class LeftItem(BaseModel):
    goalId: int
    amount: tAmount = None


class LeftoverIn(BaseModel):
    carry: tAmount = None
    items: list[LeftItem] = Field(default_factory=list, max_length=50)
    fromWalletId: int | None = None
    toWalletId: int | None = None


class BudgetsIn(BaseModel):
    rows: list[BudgetRow] = Field(default_factory=list, max_length=100)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("")
def view(owner: str = "me", period: str | None = None, vUser: dict = Depends(get_current_user)):
    return _run(lambda: bv.budget_view(get_db(), vUser, owner, period), "OK")


@router.get("/history")
def history(owner: str = "me", count: int | None = None, start: str | None = None, end: str | None = None,
            vUser: dict = Depends(get_current_user)):
    """Budget vs Actual per kategori untuk 3 / 6 / 12 periode terakhir (sejak go-live)."""
    return _run(lambda: bh.history(get_db(), vUser, owner, count, start, end), "OK")


@router.get("/{sPeriod}/leftover")
def leftover(sPeriod: str, vUser: dict = Depends(get_current_user)):
    """Sisa jatah belanja periode lalu yang masih bisa dipindahkan (ditabung / dibawa ke periode ini)."""
    return _run(lambda: bl.leftover_info(get_db(), vUser, sPeriod), "OK")


@router.post("/{sPeriod}/leftover")
def move_leftover(sPeriod: str, vBody: LeftoverIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: bl.apply_leftover(get_db(), vUser, sPeriod, vBody.model_dump()), "Leftover moved")


@router.put("/{sPeriod}/plan")
def save_plan(sPeriod: str, vBody: PlanIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: bs.save_plan(get_db(), vUser, sPeriod, vBody.model_dump()), "Plan saved")


@router.put("/{sPeriod}/categories")
def save_budgets(sPeriod: str, vBody: BudgetsIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: bs.save_budgets(get_db(), vUser, sPeriod, [r.model_dump() for r in vBody.rows]),
                "Category budgets saved")
