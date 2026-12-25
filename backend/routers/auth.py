# =========================
# ENDPOINT AUTENTIKASI (/api/auth/...)
# =========================
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from pymongo.errors import DuplicateKeyError

from core.auth_deps import get_current_user, get_session_user_any
from core.database import get_db
from services.settings.appearance_service import get_appearance
from core.response import res
from core.security import check_password_policy, cookie_params, sCOOKIE_NAME
from services.auth import auth_reset as rst
from services.auth import auth_service as svc

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    identity: str = Field(min_length=1, max_length=100)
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
def login(vBody: LoginIn):
    try:
        vUser, sToken = svc.login(get_db(), vBody.identity, vBody.password)
    except svc.AuthError as vError:
        return _err(vError)
    vResp = res(1, "Signed in", _with_appearance(vUser))
    vResp.set_cookie(value=sToken, **cookie_params())
    return vResp


def _with_appearance(vUser: dict) -> dict:
    vAp = get_appearance(get_db(), vUser["IUSERID"])
    return dict(svc.public_user(vUser), Appearance={"Theme": vAp["Theme"], "Accent": vAp["Accent"], "Lang": vAp["Lang"]})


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
    return res(1, "Password has been reset. Please sign in.")
