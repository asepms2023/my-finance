# =========================
# ENDPOINT OVERVIEW (/api/overview)
# =========================
from fastapi import APIRouter, Depends

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.overview import overview_analysis as ova
from services.overview import overview_service as ovs
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/overview", tags=["overview"])


def _run(fnAction, sOk: str):
    try:
        vData = fnAction()
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
    return res(1, sOk, vData)


@router.get("")
def overview(vUser: dict = Depends(get_current_user)):
    return _run(lambda: ovs.overview(get_db(), vUser), "OK")


@router.get("/goal-alerts")
def goal_alerts(vUser: dict = Depends(get_current_user)):
    """Peringatan 'dana kurang' (Setoran) dipisah dari /overview supaya ringkasan utama tampil lebih dulu."""
    return _run(lambda: {"GoalAlerts": ovs.goal_alerts(get_db(), vUser)}, "OK")


@router.get("/analysis")
def analysis(scope: str = "me", periods: int = 12, vUser: dict = Depends(get_current_user)):
    return _run(lambda: ova.analysis(get_db(), vUser, scope, periods), "OK")
