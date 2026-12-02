# =========================
# ENDPOINT JOB TERJADWAL (dipanggil cron-job.org)
# Header rahasia: X-MYF-JOB-KEY = JOB_KEY di environment
# =========================
import hmac

from fastapi import APIRouter, Header

from core.database import get_db
from core.response import res
from core.settings import get_settings
from services.closing import closing_service as cs
from services.period import period_service as prd
from services.recurring.recurring_service import generate_items

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


def _authorized(sKey: str | None) -> bool:
    return bool(sKey) and hmac.compare_digest(sKey, get_settings().JOB_KEY)


@router.post("/daily")
def daily(x_myf_job_key: str | None = Header(default=None)):
    if not _authorized(x_myf_job_key):
        return res(0, "Forbidden", None, 403)
    vDb = get_db()
    vCur = prd.current_period(vDb)          # buat periode baru bila sudah berganti
    aAuto = cs.auto_close_old(vDb)          # snapshot periode lama yang tidak pernah di-Close
    aLocked = prd.lock_old_periods(vDb)     # PROCMYFFAFINLOCKPRD
    nRecur = generate_items(vDb)            # PROCMYFFAFINGENRECUR
    # Notifikasi jatuh tempo (PROCMYFFAFINSENDNOTIF) ditambahkan di modul Installments
    return res(1, "Daily job done", {"CurrentPeriod": vCur["VPERIODCD"], "AutoClosed": aAuto, "Locked": aLocked,
                                     "RecurringItems": nRecur})
