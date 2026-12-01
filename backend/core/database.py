# =========================
# KONEKSI MONGODB ATLAS
# Client dibuat sekali lalu dipakai ulang (penting untuk serverless Vercel,
# agar setiap request tidak membuka koneksi baru).
# =========================
from pymongo import MongoClient
from pymongo.database import Database

from core.settings import get_settings

_vClient: MongoClient | None = None


def get_client() -> MongoClient:
    global _vClient
    if _vClient is None:
        vCfg = get_settings()
        _vClient = MongoClient(
            vCfg.MONGODB_URI,
            appname="MYFFAFIN",
            serverSelectionTimeoutMS=5000,
            tz_aware=True,  # tanggal dari database selalu bertimezone (UTC)
        )
    return _vClient


def get_db() -> Database:
    return get_client()[get_settings().MONGODB_DB]
