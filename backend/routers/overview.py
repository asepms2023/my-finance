# =========================
# ENDPOINT OVERVIEW (/api/overview)
# =========================
from fastapi import APIRouter, Depends

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services import overview_analysis as ova
from services import overview_service as ovs
from services.txn_common import TxnError

router = APIRouter(prefix="/api/overview", tags=["overview"])


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("")
def overview(scope: str = "me", vUser: dict = Depends(get_current_user)):
    return _run(lambda: ovs.overview(get_db(), vUser, scope), "OK")


@router.get("/analysis")
def analysis(scope: str = "me", periods: int = 12, vUser: dict = Depends(get_current_user)):
    return _run(lambda: ova.analysis(get_db(), vUser, scope, periods), "OK")
