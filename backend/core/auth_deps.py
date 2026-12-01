# =========================
# DEPENDENCY: USER YANG SEDANG LOGIN
# - Baca cookie MYF_SESSION -> decode JWT -> cek JTI masih aktif di MYFFAFIN_MSTUSERS
# - Sliding session: token > 5 menit diperbarui (cookie baru dipasang oleh middleware di app.py)
# =========================
from datetime import timezone

from fastapi import HTTPException, Request

from core.database import get_db
from core.security import create_session_token, decode_session_token, nRENEW_AFTER_SECONDS, sCOOKIE_NAME
from core.timeutil import now_utc

sCOL_USERS = "MYFFAFIN_MSTUSERS"


def _load_session_user(vRequest: Request) -> dict:
    sToken = vRequest.cookies.get(sCOOKIE_NAME)
    if not sToken:
        raise HTTPException(status_code=401, detail="Not authenticated")

    vPayload, sErr = decode_session_token(sToken)
    if sErr:
        vRequest.state.bClearCookie = True
        raise HTTPException(status_code=401, detail=sErr)

    vDb = get_db()
    vUser = vDb[sCOL_USERS].find_one({"IUSERID": int(vPayload["sub"]), "BACTIVE": "Y"})
    sJti = vPayload.get("jti")
    if not vUser or not sJti or sJti not in (vUser.get("AACTIVEJTI") or []):
        vRequest.state.bClearCookie = True
        raise HTTPException(status_code=401, detail="Token has been revoked")

    # Sliding session
    nAge = int(now_utc().timestamp()) - int(vPayload.get("iat", 0))
    if nAge > nRENEW_AFTER_SECONDS:
        vRequest.state.sNewToken = create_session_token(vUser["IUSERID"], sJti)
        vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": {"DLASTACTV": now_utc()}})

    vRequest.state.sJti = sJti
    return vUser


def get_session_user_any(vRequest: Request) -> dict:
    """Untuk endpoint yang tetap boleh diakses walau wajib ganti password (me, change-password, logout)."""
    return _load_session_user(vRequest)


def get_current_user(vRequest: Request) -> dict:
    """Untuk semua endpoint lain: wajib sudah ganti password sementara."""
    vUser = _load_session_user(vRequest)
    if vUser.get("BMUSTCHGPW") == "Y":
        raise HTTPException(status_code=403, detail="Password change required")
    return vUser


def as_aware(dValue):
    if dValue is not None and dValue.tzinfo is None:
        return dValue.replace(tzinfo=timezone.utc)
    return dValue
