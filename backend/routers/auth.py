# =========================
# ENDPOINT AUTENTIKASI (/api/auth/...)
# =========================
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from pymongo.errors import DuplicateKeyError

from core.auth_deps import get_current_user, get_session_user_any
from core.database import get_db
from core.demo import accounts as demo_accounts
from core.demo import is_demo
from services.settings.appearance_service import get_appearance
from core.response import res
from core.security import check_password_policy, cookie_params, sCOOKIE_NAME
from services.auth import auth_reset as rst
from services.auth import auth_device as dev
from services.auth import auth_service as svc

def sec_notify(pDb, pUser: dict, sCode: str, pParams: dict) -> None:
    """Notifikasi keamanan: selalu ke lonceng + email langsung (tidak bisa dimatikan). Gagal tidak menghalangi."""
    try:
        from core.timeutil import now_wib
        from services.notify.notify_service import notify_now
        dNow = now_wib()
        notify_now(pDb, pUser, "SECURITY", sCode, dict(pParams, Time=dNow.strftime("%d-%m-%Y %H:%M WIB")),
                   "/settings", f"SEC:{sCode}:{pUser['IUSERID']}:{dNow.isoformat()}")
    except Exception:  # noqa: BLE001
        pass


router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    identity: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=128)
    trustDevice: bool = False


class PinLoginIn(BaseModel):
    pin: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class PinSetIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)
    pin: str = Field(min_length=6, max_length=6)


class PasswordOnlyIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordIn(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=128)
    newPassword: str = Field(min_length=1, max_length=128)


class ForgotIn(BaseModel):
    email: str = Field(min_length=3, max_length=150)


class VerifyOtpIn(BaseModel):
    email: str = Field(min_length=3, max_length=150)
    otp: str = Field(min_length=4, max_length=4, pattern=r"^\d{4}$")


class ResetIn(BaseModel):
    email: str = Field(min_length=3, max_length=150)
    resetToken: str = Field(min_length=10, max_length=200)
    newPassword: str = Field(min_length=1, max_length=128)


class ProfileIn(BaseModel):
    displayName: str = Field(min_length=1, max_length=50)
    username: str = Field(min_length=3, max_length=30)
    currentPassword: str | None = Field(default=None, max_length=128)


class PolicyIn(BaseModel):
    password: str = Field(max_length=128)


def _err(vError: svc.AuthError):
    return res(0, vError.sMessage, vError.aData, vError.nHttp)


@router.post("/login")
def login(vBody: LoginIn, vRequest: Request):
    vDb = get_db()
    sDevTok = vRequest.cookies.get(dev.sDEVICE_COOKIE)
    vCur = dev._active_device(vDb, sDevTok)
    try:
        vUser, sToken = svc.login(vDb, vBody.identity, vBody.password, vCur["IUSERID"] if vCur else None)
    except svc.AuthError as vError:
        return _err(vError)
    sIp = dev.client_ip(vRequest)
    sNewDev = None
    if vCur and vCur["IUSERID"] == vUser["IUSERID"]:
        dev.touch(vDb, sDevTok, sIp)          # sudah tepercaya untuk akun ini
    elif vBody.trustDevice and not is_demo():
        if vCur:                               # perangkat ini sebelumnya dipercaya untuk akun lain
            dev._revoke(vDb, {"IDEVID": vCur["IDEVID"]}, "OTHER_ACCOUNT")
        sNewDev = dev.trust_device(vDb, vUser, vRequest.headers.get("user-agent"), sIp)
    if not (vCur and vCur["IUSERID"] == vUser["IUSERID"]) and not is_demo():  # login dari perangkat belum tepercaya
        sec_notify(vDb, vUser, "SEC_LOGIN", {"Device": dev.device_name(vRequest.headers.get("user-agent")),
                                            "Ip": dev.mask_ip(sIp) or "-"})
    vResp = res(1, "Signed in", _with_appearance(vUser))
    vResp.set_cookie(value=sToken, **cookie_params())
    if sNewDev:
        vResp.set_cookie(value=sNewDev, **dev.device_cookie_params())
    return vResp


# =========================
# LOGIN PIN + PERANGKAT TEPERCAYA
# =========================
@router.get("/pin-status")
def pin_status(vRequest: Request):
    if is_demo():  # demo: tanpa PIN / perangkat tepercaya
        return res(1, "OK", {"Available": False})
    return res(1, "OK", dev.pin_status(get_db(), vRequest.cookies.get(dev.sDEVICE_COOKIE)))


@router.get("/demo")
def demo_info():
    """Publik: apakah ini lingkungan demo + akun yang bisa dicoba (kosong di aplikasi asli)."""
    return res(1, "OK", {"Demo": is_demo(), "Accounts": demo_accounts()})


@router.post("/pin-login")
def pin_login(vBody: PinLoginIn, vRequest: Request):
    sDevTok = vRequest.cookies.get(dev.sDEVICE_COOKIE)
    try:
        vUser, sToken = dev.pin_login(get_db(), sDevTok, vBody.pin, dev.client_ip(vRequest))
    except svc.AuthError as vError:
        vResp = _err(vError)
        if (vError.aData or {}).get("NeedPassword"):
            vResp.delete_cookie(dev.sDEVICE_COOKIE, path="/api/auth")
        return vResp
    vResp = res(1, "Signed in", _with_appearance(vUser))
    vResp.set_cookie(value=sToken, **cookie_params())
    vResp.set_cookie(value=sDevTok, **dev.device_cookie_params())  # perpanjang 90 hari
    return vResp


@router.post("/forget-device")
def forget_device(vRequest: Request):
    # "Pakai akun lain" di layar PIN: lepas kepercayaan perangkat ini tanpa perlu login
    vDb = get_db()
    vCur = dev._active_device(vDb, vRequest.cookies.get(dev.sDEVICE_COOKIE))
    if vCur:
        dev._revoke(vDb, {"IDEVID": vCur["IDEVID"]}, "OTHER_ACCOUNT")
    vResp = res(1, "OK")
    vResp.delete_cookie(dev.sDEVICE_COOKIE, path="/api/auth")
    return vResp


@router.get("/security")
def security(vRequest: Request, vUser: dict = Depends(get_current_user)):
    return res(1, "OK", dict(dev.pin_info(vUser),
                             Devices=dev.list_devices(get_db(), vUser, vRequest.cookies.get(dev.sDEVICE_COOKIE))))


@router.post("/pin")
def set_pin(vBody: PinSetIn, vUser: dict = Depends(get_current_user)):
    try:
        dev.set_pin(get_db(), vUser, vBody.password, vBody.pin)
    except svc.AuthError as vError:
        return _err(vError)
    return res(1, "PIN saved")


@router.post("/pin/remove")
def remove_pin(vBody: PasswordOnlyIn, vUser: dict = Depends(get_current_user)):
    try:
        dev.remove_pin(get_db(), vUser, vBody.password)
    except svc.AuthError as vError:
        return _err(vError)
    return res(1, "PIN removed")


@router.post("/trust-this-device")
def trust_this(vBody: PasswordOnlyIn, vRequest: Request, vUser: dict = Depends(get_current_user)):
    from core.security import verify_secret
    if not verify_secret(vBody.password, vUser.get("VPASSHASH")):
        return res(0, "Your password is incorrect", None, 400)
    vDb = get_db()
    vCur = dev._active_device(vDb, vRequest.cookies.get(dev.sDEVICE_COOKIE))
    if vCur and vCur["IUSERID"] == vUser["IUSERID"]:
        return res(1, "This device is already trusted")
    if vCur:
        dev._revoke(vDb, {"IDEVID": vCur["IDEVID"]}, "OTHER_ACCOUNT")
    sTok = dev.trust_device(vDb, vUser, vRequest.headers.get("user-agent"), dev.client_ip(vRequest))
    vResp = res(1, "This device is now trusted")
    vResp.set_cookie(value=sTok, **dev.device_cookie_params())
    return vResp


@router.delete("/devices/{iDevId}")
def revoke_device(iDevId: int, vRequest: Request, vUser: dict = Depends(get_current_user)):
    try:
        dev.revoke_one(get_db(), vUser, iDevId)
    except svc.AuthError as vError:
        return _err(vError)
    return res(1, "Device removed")


@router.post("/devices/revoke-all")
def revoke_all_devices(vUser: dict = Depends(get_current_user)):
    n = dev.revoke_all(get_db(), vUser["IUSERID"], "USER")
    return res(1, "All trusted devices removed", {"Count": n})


def _with_appearance(vUser: dict) -> dict:
    vAp = get_appearance(get_db(), vUser["IUSERID"])
    from core.settings import get_settings  # noqa: PLC0415
    return dict(svc.public_user(vUser), Demo=bool(get_settings().APP_DEMO), Appearance={"Theme": vAp["Theme"], "Accent": vAp["Accent"], "Lang": vAp["Lang"], "Notes": vAp["Notes"]})


@router.get("/me")
def me(vUser: dict = Depends(get_session_user_any)):
    return res(1, "OK", _with_appearance(vUser))


@router.post("/logout")
def logout(vRequest: Request, vUser: dict = Depends(get_session_user_any)):
    svc.logout(get_db(), vUser, vRequest.state.sJti)
    vRequest.state.sNewToken = None  # jangan perpanjang sesi yang baru saja ditutup
    vResp = res(1, "Signed out")
    vResp.delete_cookie(sCOOKIE_NAME, path="/")
    return vResp


@router.post("/logout-all")
def logout_all(vRequest: Request, vUser: dict = Depends(get_session_user_any)):
    svc.logout_all(get_db(), vUser)
    vRequest.state.sNewToken = None
    vResp = res(1, "Signed out from all devices")
    vResp.delete_cookie(sCOOKIE_NAME, path="/")
    return vResp


@router.post("/change-password")
def change_password(vBody: ChangePasswordIn, vRequest: Request, vUser: dict = Depends(get_session_user_any)):
    try:
        svc.change_password(get_db(), vUser, vRequest.state.sJti, vBody.currentPassword, vBody.newPassword)
    except svc.AuthError as vError:
        return _err(vError)
    sec_notify(get_db(), vUser, "SEC_PWD_SELF", {})
    return res(1, "Password changed")


@router.put("/profile")
def update_profile(vBody: ProfileIn, vUser: dict = Depends(get_current_user)):
    try:
        vNew = svc.update_profile(get_db(), vUser, vBody.displayName, vBody.username, vBody.currentPassword)
    except svc.AuthError as vError:
        return _err(vError)
    except DuplicateKeyError:
        return res(0, "Username is already taken", None, 409)
    return res(1, "Profile updated", svc.public_user(vNew))


@router.post("/password-policy")
def password_policy(vBody: PolicyIn):
    # Validasi yang sama dengan backend, dipakai untuk popup real-time bila diperlukan
    aErrors = check_password_policy(vBody.password)
    return res(1, "OK", {"Valid": not aErrors, "Errors": aErrors})


@router.post("/forgot")
def forgot(vBody: ForgotIn):
    try:
        rst.request_otp(get_db(), vBody.email)
    except svc.AuthError as vError:
        return _err(vError)
    return res(1, svc.sGENERIC_FORGOT_MSG, {"ValidSeconds": svc.nOTP_VALID_MINUTES * 60,
                                            "ResendSeconds": svc.nOTP_RESEND_SECONDS})


@router.post("/verify-otp")
def verify_otp(vBody: VerifyOtpIn):
    try:
        sResetToken = rst.verify_otp(get_db(), vBody.email, vBody.otp)
    except svc.AuthError as vError:
        return _err(vError)
    return res(1, "Code verified", {"ResetToken": sResetToken})


@router.post("/reset-password")
def reset_password(vBody: ResetIn):
    try:
        rst.reset_password_with_token(get_db(), vBody.email, vBody.resetToken, vBody.newPassword)
    except svc.AuthError as vError:
        return _err(vError)
    sMail = vBody.email.strip().lower()
    vReset = get_db()[svc.sCOL_USERS].find_one({"BACTIVE": "Y", "$or": [{"VEMAILPRI": sMail}, {"VEMAILSEC": sMail}]})
    if vReset:
        sec_notify(get_db(), vReset, "SEC_PWD_RESET", {})
    return res(1, "Password has been reset. Please sign in.")


# rute sidik jari / Face ID di file terpisah (< 350 baris); diimpor agar terdaftar di router ini
from routers import auth_passkey  # noqa: E402,F401
