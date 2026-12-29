# =========================
# WAKTU (WIB)
# Database menyimpan UTC; semua perhitungan bisnis memakai WIB (Asia/Jakarta).
# Paket "tzdata" wajib ada agar ZoneInfo berjalan di Windows.
# =========================
from contextvars import ContextVar
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from core.settings import get_settings


def tz_app() -> ZoneInfo:
    return ZoneInfo(get_settings().APP_TIMEZONE)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def now_wib() -> datetime:
    return datetime.now(tz_app())


def to_wib(dValue: datetime) -> datetime:
    # Tanggal tanpa timezone dianggap UTC
    if dValue.tzinfo is None:
        dValue = dValue.replace(tzinfo=timezone.utc)
    return dValue.astimezone(tz_app())


# =========================
# TANGGAL TANPA JAM (untuk periode) - selalu dihitung dalam WIB
# =========================
from datetime import date, time, timedelta  # noqa: E402


def wib_date(dValue: datetime) -> date:
    """Datetime dari database (UTC) -> tanggal kalender WIB."""
    return to_wib(dValue).date()


def wib_start(dDate: date) -> datetime:
    """Tanggal WIB -> datetime 00:00 WIB (aware), disimpan MongoDB sebagai UTC."""
    return datetime.combine(dDate, time.min, tzinfo=tz_app())


def wib_end_exclusive(dDate: date) -> datetime:
    """00:00 WIB hari berikutnya; dipakai sebagai batas atas (<) rentang tanggal."""
    return wib_start(dDate + timedelta(days=1))


_vSimToday: ContextVar[date | None] = ContextVar("myf_sim_today", default=None)


def set_sim_today(pDay: date | None):
    """Khusus pembuat data demo (services/demo): "hari ini" palsu hanya di alur yang sedang berjalan.
    Memakai ContextVar sehingga request lain yang berjalan bersamaan tetap memakai tanggal asli."""
    return _vSimToday.set(pDay)


def test_today() -> date | None:
    """TEST_TODAY di .env (tes lokal). Diabaikan kecuali DVMYFIN + development."""
    if (dSim := _vSimToday.get()) is not None:
        return dSim
    vCfg = get_settings()
    if not vCfg.TEST_TODAY or vCfg.MONGODB_DB != "DVMYFIN" or vCfg.APP_ENV != "development":
        return None
    try:
        return date.fromisoformat(vCfg.TEST_TODAY.strip())
    except ValueError:
        return None


def today_wib() -> date:
    return test_today() or now_wib().date()
