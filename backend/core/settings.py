# =========================
# SETTINGS (dibaca dari .env di laptop / Environment Variables di Vercel)
# =========================
from functools import lru_cache

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

aALLOWED_DB = ("DVMYFIN", "DBMYFIN", "DEMOMYFIN")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_ENV: str = "development"
    MONGODB_URI: str
    MONGODB_DB: str = "DVMYFIN"
    JWT_SECRET_KEY: str
    GMAIL_SENDER_EMAIL: str = ""
    GMAIL_APP_PASSWORD: str = ""
    JOB_KEY: str = ""
    FRONTEND_ORIGIN: str = "http://localhost:5173"
    # Origin tambahan yang boleh dipakai untuk sidik jari/Face ID (WebAuthn), dipisah koma. Mis. alamat tunnel uji.
    WEBAUTHN_ORIGINS: str = ""
    APP_TIMEZONE: str = "Asia/Jakarta"
    # Khusus tes lokal: anggap "hari ini" = tanggal ini (YYYY-MM-DD). Hanya berlaku bila MONGODB_DB=DVMYFIN
    # dan APP_ENV=development; di production selalu diabaikan. Kosongkan setelah selesai tes.
    TEST_TODAY: str = ""
    # Mode demo (lingkungan demo untuk dicoba orang lain): unduhan, keamanan akun & email dimatikan,
    # data direset tiap hari (POST /api/jobs/demo-reset). Hanya boleh dengan database berawalan DEMO.
    APP_DEMO: bool = False

    # =========================
    # VALIDASI
    # =========================
    @field_validator("APP_ENV")
    @classmethod
    def _check_env(cls, sValue: str) -> str:
        if sValue not in ("development", "production"):
            raise ValueError("APP_ENV must be 'development' or 'production'")
        return sValue

    @field_validator("MONGODB_DB")
    @classmethod
    def _check_db(cls, sValue: str) -> str:
        if sValue not in aALLOWED_DB:
            raise ValueError(f"MONGODB_DB must be one of {aALLOWED_DB}")
        return sValue

    @model_validator(mode="after")
    def _check_demo(self):
        # database demo selalu berpasangan dengan APP_DEMO: data pribadi tidak mungkin ikut direset
        if self.APP_DEMO != self.MONGODB_DB.startswith("DEMO"):
            raise ValueError("APP_DEMO=true must be used with a DEMO* database (and only then)")
        return self

    @field_validator("JWT_SECRET_KEY")
    @classmethod
    def _check_secret(cls, sValue: str) -> str:
        if len(sValue) < 32:
            raise ValueError("JWT_SECRET_KEY is too short (min 32 characters)")
        return sValue


@lru_cache
def get_settings() -> Settings:
    return Settings()
