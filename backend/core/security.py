# =========================
# KEAMANAN: password policy, bcrypt, JWT sesi, cookie
# Pola token mengikuti referensi token API pemilik (HS256 + JTI).
# =========================
import hashlib
import re
import secrets
import string
import uuid
from datetime import timedelta

import bcrypt
import jwt

from core.settings import get_settings
from core.timeutil import now_utc

sCOOKIE_NAME = "MYF_SESSION"
nSESSION_MINUTES = 30        # idle timeout
nRENEW_AFTER_SECONDS = 300   # token diperbarui jika umurnya > 5 menit (sliding session)
nMAX_DEVICES = 3             # maksimal 3 perangkat aktif per user

# =========================
# PASSWORD POLICY (BRD 5.4)
# 8-64 karakter, wajib huruf + angka, hanya simbol @ _ - ! . $ # &
# Karakter % * / \ < > ; ' " dilarang (keputusan pemilik)
# =========================
sALLOWED_SYMBOLS = "@_-!.$#&"
sBANNED_CHARS = "%*/\\<>;'\""
_reALLOWED = re.compile(r"^[A-Za-z0-9@_\-!.$#&]+$")


def check_password_policy(sPassword: str) -> list[str]:
    """Mengembalikan daftar pelanggaran (kosong = valid)."""
    aErrors = []
    if len(sPassword) < 8:
        aErrors.append("Password must be at least 8 characters")
    if len(sPassword) > 64:
        aErrors.append("Password must be at most 64 characters")
    if not re.search(r"[A-Za-z]", sPassword) or not re.search(r"[0-9]", sPassword):
        aErrors.append("Password must contain both letters and numbers")
    if any(sChar in sBANNED_CHARS for sChar in sPassword):
        aErrors.append("Password must not contain % * / \\ < > ; ' \"")
    elif sPassword and not _reALLOWED.match(sPassword):
        aErrors.append(f"Only letters, numbers and {sALLOWED_SYMBOLS} are allowed")
    return aErrors


def hash_secret(sPlain: str) -> str:
    return bcrypt.hashpw(sPlain.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_secret(sPlain: str, sHash: str | None) -> bool:
    if not sHash:
        return False
    try:
        return bcrypt.checkpw(sPlain.encode("utf-8"), sHash.encode("utf-8"))
    except ValueError:
        return False


def sha256_hex(sValue: str) -> str:
    return hashlib.sha256(sValue.encode("utf-8")).hexdigest()


def generate_otp() -> str:
    return f"{secrets.randbelow(10000):04d}"


def generate_temp_password(nLength: int = 10) -> str:
    """Password sementara acak yang memenuhi policy (huruf + angka + 1 simbol)."""
    sAlphabet = string.ascii_letters + string.digits
    while True:
        aChars = [secrets.choice(sAlphabet) for _ in range(nLength - 1)] + [secrets.choice("@_-!#")]
        secrets.SystemRandom().shuffle(aChars)
        sValue = "".join(aChars)
        if not check_password_policy(sValue):
            return sValue


# =========================
# JWT SESI
# =========================
def new_jti() -> str:
    return str(uuid.uuid4())


def create_session_token(iUserId: int, sJti: str) -> str:
    dNow = now_utc()
    vPayload = {
        "sub": str(iUserId),
        "jti": sJti,
        "iat": int(dNow.timestamp()),
        "exp": int((dNow + timedelta(minutes=nSESSION_MINUTES)).timestamp()),
    }
    return jwt.encode(vPayload, get_settings().JWT_SECRET_KEY, algorithm="HS256")


def decode_session_token(sToken: str) -> tuple[dict | None, str | None]:
    try:
        return jwt.decode(sToken, get_settings().JWT_SECRET_KEY, algorithms=["HS256"]), None
    except jwt.ExpiredSignatureError:
        return None, "Token expired"
    except jwt.InvalidTokenError:
        return None, "Invalid token"


def cookie_params() -> dict:
    bIsProd = get_settings().APP_ENV == "production"
    return {
        "key": sCOOKIE_NAME,
        "httponly": True,
        "secure": bIsProd,
        "samesite": "strict",
        "path": "/",
        "max_age": nSESSION_MINUTES * 60,
    }
