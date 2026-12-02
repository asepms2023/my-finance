# =========================
# ENDPOINT PERIOD CLOSING (/api/closing)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db, run_txn
from core.response import res
from services.closing import closing_auto as ca
from services.closing import closing_recon as rc
from services.closing import closing_service as cs
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/closing", tags=["closing"])


class ReconRow(BaseModel):
    walletId: int
    real: str | float | int | None = None


class ReconIn(BaseModel):
    rows: list[ReconRow] = Field(default_factory=list, max_length=50)


class ReopenIn(BaseModel):
    reason: str = Field(default="", max_length=300)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("")
def get_closing(period: str | None = None, vUser: dict = Depends(get_current_user)):
    return _run(lambda: cs.view(get_db(), vUser, period), "OK")


@router.put("/{sCode}/reconcile")
def put_recon(sCode: str, vBody: ReconIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: rc.save_recon(get_db(), vUser, sCode, [r.model_dump() for r in vBody.rows]), "Balances saved")


@router.post("/{sCode}/close")
def post_close(sCode: str, vUser: dict = Depends(get_current_user)):
    return _run(lambda: cs.close(get_db(), vUser, sCode, run_txn), "Period closed")


@router.post("/{sCode}/reopen")
def post_reopen(sCode: str, vBody: ReopenIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: cs.reopen(get_db(), vUser, sCode, vBody.reason, run_txn), "Period reopened")


@router.post("/{sCode}/ack")
def post_ack(sCode: str, vUser: dict = Depends(get_current_user)):
    """Banner auto-close: angka sudah dicek dan benar."""
    return _run(lambda: ca.acknowledge(get_db(), vUser, sCode), "Noted")
