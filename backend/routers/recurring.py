# =========================
# ENDPOINT TRANSAKSI BERULANG (/api/recurring)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db, run_txn
from core.response import res
from services.recurring import recurring_service as svc
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/recurring", tags=["recurring"])

tAmount = str | float | int | None


class TemplateIn(BaseModel):
    type: str = Field(default="", max_length=10)
    trfType: str | None = Field(default=None, max_length=10)
    categoryId: int | None = None
    walletId: int | None = None
    toWalletId: int | None = None
    amount: tAmount = None
    mode: str = Field(default="FLAT", max_length=12)
    dayOfMonth: int | None = None
    everyMonths: int | None = None  # ulangi tiap N bulan (1-12), dihitung dari bulan tanggal mulai
    startDate: str | None = Field(default=None, max_length=10)
    endDate: str | None = Field(default=None, max_length=10)
    note: str | None = Field(default=None, max_length=300)


class ActiveIn(BaseModel):
    active: bool


class ConfirmIn(BaseModel):
    amount: tAmount = None
    date: str | None = Field(default=None, max_length=10)


class NoteIn(BaseModel):
    note: str | None = Field(default=None, max_length=300)


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=300)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("")
def templates(vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.list_templates(get_db(), vUser), "OK")


@router.post("")
def create(vBody: TemplateIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.create_template(get_db(), vUser, vBody.model_dump()), "Recurring item created")


@router.put("/{iRecurId}")
def update(iRecurId: int, vBody: TemplateIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.update_template(get_db(), vUser, iRecurId, vBody.model_dump()),
                "Saved. Changes apply from the next period")


@router.post("/{iRecurId}/active")
def active(iRecurId: int, vBody: ActiveIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.set_active(get_db(), vUser, iRecurId, vBody.active),
                "Recurring item resumed" if vBody.active else "Recurring item stopped")


@router.get("/items")
def items(period: str | None = None, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.list_items(get_db(), vUser, period), "OK")


@router.post("/items/{iItemId}/confirm")
def confirm(iItemId: int, vBody: ConfirmIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.confirm_item(get_db(), vUser, iItemId, vBody.model_dump(), run_txn), "Confirmed")


@router.post("/items/{iItemId}/skip")
def skip(iItemId: int, vBody: NoteIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.skip_item(get_db(), vUser, iItemId, vBody.note), "Skipped for this period")


@router.post("/items/{iItemId}/unskip")
def unskip(iItemId: int, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.unskip_item(get_db(), vUser, iItemId), "Back to To confirm")


@router.post("/items/{iItemId}/undo")
def undo(iItemId: int, vBody: ReasonIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: svc.undo_confirm(get_db(), vUser, iItemId, vBody.reason, run_txn), "Confirmation undone")
