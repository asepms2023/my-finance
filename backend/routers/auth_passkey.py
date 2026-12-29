# =========================
# ROUTER AUTH - masuk dengan sidik jari / Face ID / Windows Hello (WebAuthn)
# Dipisah dari routers/auth.py (< 350 baris per file); rute terdaftar di router /api/auth yang sama
# =========================
from fastapi import Depends, Request
from pydantic import BaseModel, Field

from core.auth_deps import get_current_user
from core.database import get_db
from core.response import res
from core.security import cookie_params
from routers.auth import _err, _with_appearance, router
from services.auth import auth_device as dev
from services.auth import auth_passkey as pk
from services.auth import auth_service as svc


class PasskeyPinIn(BaseModel):
    pin: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class PasskeyCredIn(BaseModel):
    credential: dict


def _tok(vRequest: Request) -> str | None:
    return vRequest.cookies.get(dev.sDEVICE_COOKIE)


@router.post("/passkey/register-options")
def passkey_register_options(vBody: PasskeyPinIn, vRequest: Request, vUser: dict = Depends(get_current_user)):
    try:
        return res(1, "OK", pk.register_options(get_db(), vUser, _tok(vRequest), vBody.pin,
                                                vRequest.headers.get("origin")))
    except svc.AuthError as vError:
        return _err(vError)


@router.post("/passkey/register")
def passkey_register(vBody: PasskeyCredIn, vRequest: Request, vUser: dict = Depends(get_current_user)):
    try:
        pk.register_verify(get_db(), vUser, _tok(vRequest), vBody.credential)
    except svc.AuthError as vError:
        return _err(vError)
    return res(1, "Fingerprint sign-in is on for this device")


@router.post("/passkey/remove")
def passkey_remove(vRequest: Request, vUser: dict = Depends(get_current_user)):
    try:
        pk.remove(get_db(), vUser, _tok(vRequest))
    except svc.AuthError as vError:
        return _err(vError)
    return res(1, "Fingerprint sign-in is off for this device")


@router.post("/passkey/login-options")
def passkey_login_options(vRequest: Request):
    try:
        return res(1, "OK", pk.login_options(get_db(), _tok(vRequest), vRequest.headers.get("origin")))
    except svc.AuthError as vError:
        return _err(vError)


@router.post("/passkey/login")
def passkey_login(vBody: PasskeyCredIn, vRequest: Request):
    sDevTok = _tok(vRequest)
    try:
        vUser, sToken = pk.login_verify(get_db(), sDevTok, vBody.credential, dev.client_ip(vRequest))
    except svc.AuthError as vError:
        return _err(vError)
    vResp = res(1, "Signed in", _with_appearance(vUser))
    vResp.set_cookie(value=sToken, **cookie_params())
    vResp.set_cookie(value=sDevTok, **dev.device_cookie_params())  # perpanjang 90 hari
    return vResp
