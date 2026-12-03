# =========================
# ENDPOINT SAVINGS GOALS (/api/goals)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.goal import goal_alloc as ga
from services.goal import goal_move as gm
from services.goal import goal_service as gs
from services.goal import goal_trx as gt
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/goals", tags=["goals"])

tAmount = str | float | int | None


class GoalIn(BaseModel):
    name: str = Field(default="", max_length=80)
    scope: str = Field(default="PERSONAL", max_length=10)
    target: tAmount = None
    deadline: str | None = Field(default=None, max_length=7)
    mySharePct: int | None = None
    emergency: bool = False
    initialBalance: tAmount = None
    initialWalletId: int | None = None
    note: str | None = Field(default=None, max_length=300)


class StatusIn(BaseModel):
    status: str = Field(default="", max_length=12)


class MoveIn(BaseModel):
    walletId: int | None = None
    toWalletId: int | None = None
    mode: str | None = Field(default=None, max_length=10)
    categoryId: int | None = None
    amount: tAmount = None
    date: str = Field(default="", max_length=10)
    note: str | None = Field(default=None, max_length=300)


class AllocateIn(BaseModel):
    amount: tAmount = None
    urgentPct: int | None = None


class SplitItem(BaseModel):
    goalId: int
    amount: tAmount = None


class DepositManyIn(BaseModel):
    items: list[SplitItem] = Field(default_factory=list, max_length=50)
    fromWalletId: int | None = None
    toWalletId: int | None = None
    note: str | None = Field(default=None, max_length=300)


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=300)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.post("/allocate")
def allocate(vBody: AllocateIn, vUser: dict = Depends(get_current_user)):
    """Usulan pembagian satu setoran ke beberapa goal (urgent % / santai), belum menyimpan apa pun."""
    return _run(lambda: ga.allocate(get_db(), vUser, vBody.amount, vBody.urgentPct), "OK")


@router.post("/deposit-many")
def deposit_many(vBody: DepositManyIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: ga.deposit_many(get_db(), vUser, [i.model_dump() for i in vBody.items], vBody.fromWalletId,
                                        vBody.toWalletId, vBody.note), "Deposited to goals")


@router.get("")
def goals(includeClosed: bool = False, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gt.list_goals(get_db(), vUser, includeClosed), "OK")


@router.post("")
def create(vBody: GoalIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gs.create_goal(get_db(), vUser, vBody.model_dump()), "Goal created")


@router.put("/{iGoalId}")
def update(iGoalId: int, vBody: GoalIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gs.update_goal(get_db(), vUser, iGoalId, vBody.model_dump()), "Goal updated")


@router.post("/{iGoalId}/status")
def status(iGoalId: int, vBody: StatusIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gs.set_status(get_db(), vUser, iGoalId, vBody.status), "Goal status updated")


@router.get("/{iGoalId}/history")
def history(iGoalId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gt.goal_history(get_db(), vUser, iGoalId), "OK")


@router.post("/{iGoalId}/deposit")
def deposit(iGoalId: int, vBody: MoveIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gm.move(get_db(), vUser, iGoalId, "IN", vBody.model_dump()), "Deposit saved")


@router.post("/{iGoalId}/withdraw")
def withdraw(iGoalId: int, vBody: MoveIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gm.move(get_db(), vUser, iGoalId, "OUT", vBody.model_dump()), "Withdrawal saved")


@router.post("/entries/{iTrxId}/void")
def void(iTrxId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: gm.void_trx(get_db(), vUser, iTrxId, vBody.reason), "Entry voided")
