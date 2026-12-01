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
from core.timeutil import now_wib

router = APIRouter(prefix="/api", tags=["health"])
vLog = logging.getLogger("myffafin")


@router.get("/health")
def health():
    vCfg = get_settings()
    vLog.info("Health | start")

    # Langkah 1: waktu WIB
    try:
        sNowWib = now_wib().isoformat()
    except Exception as vError:
        vLog.error(f"Health | timezone failed | {vError!r}\n{traceback.format_exc()}")
        return res(0, "Timezone error", {"Error": type(vError).__name__, "Detail": str(vError)[:300]}, 500)

    # Langkah 2: koneksi & ping MongoDB
    try:
        get_db().command("ping")
    except Exception as vError:
        vLog.error(f"Health | DB ping failed | {vError!r}\n{traceback.format_exc()}")
        # Detail error ditampilkan agar mudah didiagnosis (pesan PyMongo tidak memuat password)
        return res(0, "Database unreachable", {
            "Db": vCfg.MONGODB_DB,
            "Error": type(vError).__name__,
            "Detail": str(vError)[:300],
        }, 503)

    vLog.info("Health | ok")
    return res(1, "Running", {
        "App": "MYFFAFIN",
        "Env": vCfg.APP_ENV,
        "Db": vCfg.MONGODB_DB,
        "DbStatus": "connected",
        "ServerTimeWib": sNowWib,
    })


# =========================
# DIAGNOSIS SEMENTARA (hapus setelah deploy Vercel stabil)
# /api/ping       -> endpoint sinkron tanpa database & tanpa timezone
# /api/ping-async -> endpoint async tanpa database
# =========================
@router.get("/ping")
def ping():
    return {"Status": 1, "Message": "pong-sync"}


@router.get("/ping-async")
async def ping_async():
    return {"Status": 1, "Message": "pong-async"}