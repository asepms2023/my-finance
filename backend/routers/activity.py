# =========================
# ENDPOINT LOG AKTIVITAS (/api/activity) - baca saja
#   GET /?who=ALL|ME|PARTNER|SYSTEM&group=&q=&days=7|30|90|0&page=1&size=20
# =========================
from fastapi import APIRouter, Depends, Query

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from services.activity import activity_service as act
from services.transaction.txn_common import TxnError

router = APIRouter(prefix="/api/activity", tags=["activity"])


@router.get("")
def activity(who: str = Query("ALL", max_length=10), group: str = Query("", max_length=12),
             q: str = Query("", max_length=60), days: int = Query(30, ge=0, le=3650),
             page: int = Query(1, ge=1, le=100000), size: int = Query(20, ge=5, le=100),
             vUser: dict = Depends(get_current_user)):
    try:
        return res(1, "OK", act.view(get_db(), vUser, who.upper(), group.upper(), q, days, page, size))
    except TxnError as vError:
        return res(0, vError.sMessage, None, vError.nHttp)
