# =========================
# WAKTU (WIB)
# Database menyimpan UTC; semua perhitungan bisnis memakai WIB (Asia/Jakarta).
# Paket "tzdata" wajib ada agar ZoneInfo berjalan di Windows.
# =========================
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
