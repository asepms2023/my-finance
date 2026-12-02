# =========================
# ENDPOINT PAYLATER ADVISOR (/api/advisor)
# =========================
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.advisor import advisor_service as adv
from services.advisor import advisor_whatif as wif
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/advisor", tags=["advisor"])

tAmount = str | float | int | None


class WhatIfIn(BaseModel):
    principal: tAmount = None
    tenor: int | None = None
    installment: tAmount = None
    mode: str = Field(default="FLAT", max_length=12)
    startPeriod: str | None = Field(default=None, max_length=7)
    firstDueDate: str | None = Field(default=None, max_length=10)


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("")
def advisor(vUser: dict = Depends(get_current_user)):
    return _run(lambda: adv.advisor_view(get_db(), vUser), "OK")


@router.post("/what-if")
def what_if(vBody: WhatIfIn, vUser: dict = Depends(get_current_user)):
    return _run(lambda: wif.what_if(get_db(), vUser, vBody.model_dump()), "OK")
