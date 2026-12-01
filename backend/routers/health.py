# =========================
# ENDPOINT: HEALTH CHECK
# GET /api/health -> cek API hidup + ping MongoDB
# Dipakai juga oleh cron-job.org agar Atlas tidak di-pause karena tidak aktif.
# =========================
import logging

from fastapi import APIRouter
from pymongo.errors import PyMongoError

from core.database import get_db
from core.response import res
from core.settings import get_settings
from core.timeutil import now_wib

router = APIRouter(prefix="/api", tags=["health"])
vLog = logging.getLogger("myffafin")


@router.get("/health")
def health():
    vCfg = get_settings()

    try:
        get_db().command("ping")
    except PyMongoError as vError:
        vLog.error(f"Health | DB ping failed | {vError!r}")
        return res(0, "Database unreachable", {"Db": vCfg.MONGODB_DB}, 503)

    return res(1, "Running", {
        "App": "MYFFAFIN",
        "Env": vCfg.APP_ENV,
        "Db": vCfg.MONGODB_DB,
        "DbStatus": "connected",
        "ServerTimeWib": now_wib().isoformat(),
    })
