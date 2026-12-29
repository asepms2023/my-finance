# =========================
# ENDPOINT JOB TERJADWAL (dipanggil cron-job.org)
# Header rahasia: X-MYF-JOB-KEY = JOB_KEY di environment
# =========================
import hmac

from fastapi import APIRouter, Header

from core.database import get_db, run_txn
from core.response import res
from core.settings import get_settings
from services.closing import closing_auto as ca
from services.closing import closing_service as cs
from services.notify import notify_service as ns
from services.period import period_service as prd
from services.recurring.recurring_service import generate_items
from services.settings import storage_service as stg

from services.goal.goal_cleanup import purge_cancelled
from services.goal.goal_cycle import roll_repeating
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
    aGrace = ca.auto_close_due(vDb, run_txn)  # Period Closing otomatis setelah masa tenggang (3 / 7 hari)
    aLocked = prd.lock_old_periods(vDb)     # PROCMYFFAFINLOCKPRD
    nRecur = generate_items(vDb)            # PROCMYFFAFINGENRECUR
    vGoals = purge_cancelled(vDb)           # goal dibatalkan > 30 hari: dihapus (tanpa riwayat uang) / diarsipkan
    vGoals["Rolled"] = roll_repeating(vDb)  # goal berulang: tenggat maju N bulan setelah lewat
    try:
        vStorage = stg.daily_check(vDb)     # sampel storage, bersih-bersih log lama, notifikasi bila ≥ 90% / 95%
    except Exception as vErr:  # storage tidak boleh menggagalkan job harian lainnya
        vStorage = {"Error": repr(vErr)[:200]}
    vNotif = ns.daily_notify(vDb)           # PROCMYFFAFINSENDNOTIF: lonceng + 1 email per user, hanya bila ada isi
    return res(1, "Daily job done", {"CurrentPeriod": vCur["VPERIODCD"], "AutoClosed": aAuto + aGrace,
                                     "Locked": aLocked, "RecurringItems": nRecur, "Emails": vNotif,
                                     "Storage": vStorage, "CancelledGoals": vGoals})


@router.post("/daily-notify")
def daily_notify(x_myf_job_key: str | None = Header(default=None)):
    """Nama lama di BRD; isinya sama dengan /daily."""
    return daily(x_myf_job_key)


@router.post("/demo-reset")
def demo_reset(x_myf_job_key: str | None = Header(default=None)):
    """Khusus lingkungan demo: buat ulang seluruh data dummy sampai hari ini (dipanggil cron tiap 00.00 WIB)."""
    if not _authorized(x_myf_job_key):
        return res(0, "Forbidden", None, 403)
    from core.demo import is_demo  # noqa: PLC0415
    from services.demo import demo_load  # noqa: PLC0415
    if not is_demo():
        return res(0, "Not found", None, 404)
    try:
        vOut = demo_load.reset(get_db())
    except demo_load.DemoGuardError as vErr:
        return res(0, str(vErr), None, 409)
    return res(1, "Demo data reset", vOut)
