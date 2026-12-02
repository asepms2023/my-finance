# =========================
# ENDPOINT: HEALTH CHECK
# GET /api/health -> cek API hidup + ping MongoDB
# Dipakai juga oleh cron-job.org agar Atlas tidak di-pause karena tidak aktif.
# =========================
import logging
import traceback

from fastapi import APIRouter

from core.database import get_db
from core.response import res
from core.settings import get_settings
from core.timeutil import now_wib, test_today

router = APIRouter(prefix="/api", tags=["health"])
vLog = logging.getLogger("myffafin")


@router.get("/health")
def health():
    vCfg = get_settings()
    bIsProd = vCfg.APP_ENV == "production"

    try:
        get_db().command("ping")
    except Exception as vError:
        vLog.error(f"Health | DB ping failed | {vError!r}\n{traceback.format_exc()}")
        aData = {"Db": vCfg.MONGODB_DB, "Error": type(vError).__name__}
        # Detail error hanya ditampilkan di development (produksi: cek Vercel Runtime Logs)
        if not bIsProd:
            aData["Detail"] = str(vError)[:300]
        return res(0, "Database unreachable", aData, 503)

    return res(1, "Running", {
        "App": "MYFFAFIN",
        "Env": vCfg.APP_ENV,
        "Db": vCfg.MONGODB_DB,
        "DbStatus": "connected",
        "ServerTimeWib": now_wib().isoformat(),
        "TestToday": test_today().isoformat() if test_today() else None,
    })
