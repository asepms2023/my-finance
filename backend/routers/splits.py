# =========================
# ENDPOINT SPLIT BILL (/api/splits)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db, run_txn
from core.response import res
from services.split import split_partner as sp
from services.split import split_remind as sr
from services.split import split_service as ss
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/splits", tags=["splits"])

tAmount = str | float | int | None


class SplitIn(BaseModel):
    date: str = Field(default="", max_length=10)
    total: tAmount = None
    myShare: tAmount = None
    categoryId: int | None = None
    walletId: int | None = None
    mode: str = Field(default="", max_length=10)
    note: str | None = Field(default=None, max_length=300)
    goalItemId: int | None = None  # pos / item goal yang dibayar (nilai total split)


class ConfirmIn(BaseModel):
    walletId: int | None = None


class WriteOffIn(BaseModel):
    amount: tAmount = None


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=300)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("")
def splits(period: str | None = None, includeVoid: bool = False, state: str | None = None,
           vUser: dict = Depends(get_current_user)):
    def load():
        vDb = get_db()
        return dict(sp.list_view(vDb, vUser, period, includeVoid, state), Reminder=sr.reminder_info(vDb, vUser))

    return _run(load, "OK")


@router.post("/write-off")
def write_off(vBody: WriteOffIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: sp.write_off(get_db(), vUser, vBody.amount, run_txn), "Remaining amount written off")


@router.post("/remind")
def remind(vUser: dict = Depends(get_current_user)):
    return _run(lambda: sr.send_reminder(get_db(), vUser), "Reminder sent")


@router.get("/balance")
def balance(vUser: dict = Depends(get_current_user)):
    return _run(lambda: sp.balance_view(get_db(), vUser), "OK")


@router.post("")
def create(vBody: SplitIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: ss.create(get_db(), vUser, vBody.model_dump(), run_txn), "Split bill saved")


@router.put("/{iSplitId}")
def update(iSplitId: int, vBody: SplitIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: ss.update(get_db(), vUser, iSplitId, vBody.model_dump(), run_txn), "Split bill updated")


@router.post("/{iSplitId}/void")
def void(iSplitId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: ss.void(get_db(), vUser, iSplitId, vBody.reason, run_txn), "Split bill voided")


@router.post("/{iSplitId}/confirm")
def confirm(iSplitId: int, vBody: ConfirmIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: sp.confirm(get_db(), vUser, iSplitId, vBody.walletId, run_txn), "Share confirmed")


@router.post("/{iSplitId}/reject")
def reject(iSplitId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: sp.reject(get_db(), vUser, iSplitId, vBody.reason, run_txn), "Share rejected")
