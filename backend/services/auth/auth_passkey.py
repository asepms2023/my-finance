# =========================
# MASUK DENGAN SIDIK JARI / FACE ID / WINDOWS HELLO (WebAuthn passkey, Des 2026)
# - Satu passkey per PERANGKAT TEPERCAYA: data disimpan di dokumen perangkat (MYFFAFIN_TXNDEVICES).
#   Perangkat dicabut (ganti password, cabut, salah PIN 5x, 90 hari) -> passkey ikut tidak berlaku.
# - Mengaktifkan wajib: sudah login + perangkat tepercaya + PIN benar.
# - Data sidik jari tidak pernah dikirim: server hanya menyimpan kunci publik dan memeriksa tanda tangan.
# - Tantangan (challenge) disimpan di dokumen perangkat, berlaku 5 menit, sekali pakai (cocok untuk serverless).
# Kolom baru: VPKCRED, VPKKEY, IPKSIGN, DPKSET, DPKUSED, VPKCHAL, VPKCHALKIND, VPKRP, DPKCHAL
# =========================
import json
from datetime import timedelta
from urllib.parse import urlparse

from webauthn import (generate_authentication_options, generate_registration_options, options_to_json,
                      verify_authentication_response, verify_registration_response)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.structs import (AuthenticatorAttachment, AuthenticatorSelectionCriteria,
                                      PublicKeyCredentialDescriptor, ResidentKeyRequirement,
                                      UserVerificationRequirement)

from core.audit import write_audit
from core.auth_deps import as_aware
from core.security import verify_secret
from core.settings import get_settings
from core.timeutil import now_utc
from services.auth.auth_device import _active_device, _revoke, nPIN_MAX_FAIL, sCOL_DEV
from services.auth.auth_service import AuthError, _start_session, sCOL_USERS

nCHAL_MIN = 5
sRP_NAME = "myfinaa"


def allowed_origins() -> list[str]:
    vSet = get_settings()
    aOut = [vSet.FRONTEND_ORIGIN.rstrip("/")]
    aOut += [s.strip().rstrip("/") for s in (vSet.WEBAUTHN_ORIGINS or "").split(",") if s.strip()]
    return aOut


def pick_origin(sOrigin: str | None) -> str:
    """Origin dari header permintaan bila ada di daftar izin; selain itu FRONTEND_ORIGIN."""
    aOk = allowed_origins()
    s = (sOrigin or "").rstrip("/")
    return s if s in aOk else aOk[0]


def _rp_id(sOrigin: str) -> str:
    return urlparse(sOrigin).hostname or "localhost"


def _device_with_user(vDb, sDevTok: str | None, iUserId: int | None = None) -> tuple[dict, dict]:
    vDev = _active_device(vDb, sDevTok)
    if not vDev or (iUserId is not None and vDev["IUSERID"] != iUserId):
        raise AuthError(400, "This device is not trusted yet. Trust this device and create a PIN first.",
                        {"NeedTrust": True})
    vUser = vDb[sCOL_USERS].find_one({"IUSERID": vDev["IUSERID"], "BACTIVE": "Y"})
    if not vUser:
        raise AuthError(401, "Sign in with your password.", {"NeedPassword": True})
    return vDev, vUser


def _save_challenge(vDb, vDev: dict, bChal: bytes, sKind: str, sRp: str) -> None:
    vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]}, {"$set": {
        "VPKCHAL": bytes_to_base64url(bChal), "VPKCHALKIND": sKind, "VPKRP": sRp, "DPKCHAL": now_utc()}})


def _take_challenge(vDb, vDev: dict, sKind: str) -> tuple[bytes, str]:
    """Ambil lalu hapus tantangan (sekali pakai)."""
    sChal, sRp, dAt = vDev.get("VPKCHAL"), vDev.get("VPKRP"), as_aware(vDev.get("DPKCHAL"))
    vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]},
                             {"$unset": {"VPKCHAL": "", "VPKCHALKIND": "", "VPKRP": "", "DPKCHAL": ""}})
    if not sChal or vDev.get("VPKCHALKIND") != sKind or not dAt or now_utc() - dAt > timedelta(minutes=nCHAL_MIN):
        raise AuthError(400, "The fingerprint request expired. Please try again.")
    return base64url_to_bytes(sChal), sRp


def passkey_status(vDev: dict | None) -> bool:
    return bool(vDev and vDev.get("VPKCRED"))


# =========================
# DAFTAR (mengaktifkan di perangkat ini)
# =========================
def register_options(vDb, vUser: dict, sDevTok: str | None, sPin: str, sOrigin: str | None) -> dict:
    vDev, _ = _device_with_user(vDb, sDevTok, vUser["IUSERID"])
    if not vUser.get("VPINHASH"):
        raise AuthError(400, "Create a PIN first, then turn on fingerprint sign-in.")
    if not verify_secret(sPin or "", vUser["VPINHASH"]):
        nFail = (vDev.get("IPINFAIL") or 0) + 1  # hitungan salah PIN sama dengan login PIN
        if nFail >= nPIN_MAX_FAIL:
            _revoke(vDb, {"IDEVID": vDev["IDEVID"]}, "PIN_FAIL")
            write_audit(vDb, vUser["IUSERID"], "DEVICE_REVOKED_PIN_FAIL", "DEVICE", vDev["IDEVID"])
            raise AuthError(400, "Wrong PIN 5 times. This device is no longer trusted: sign in with your password.",
                            {"NeedPassword": True})
        vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]}, {"$set": {"IPINFAIL": nFail}})
        raise AuthError(400, f"Wrong PIN. {nPIN_MAX_FAIL - nFail} tries left.")
    vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]}, {"$set": {"IPINFAIL": 0}})
    sOrg = pick_origin(sOrigin)
    vOpts = generate_registration_options(
        rp_id=_rp_id(sOrg), rp_name=sRP_NAME, user_name=vUser["VUSERNAME"],
        user_id=str(vUser["IUSERID"]).encode(), user_display_name=vUser.get("VDISPNAME") or vUser["VUSERNAME"],
        authenticator_selection=AuthenticatorSelectionCriteria(
            authenticator_attachment=AuthenticatorAttachment.PLATFORM,
            resident_key=ResidentKeyRequirement.DISCOURAGED,
            user_verification=UserVerificationRequirement.REQUIRED),
        timeout=nCHAL_MIN * 60000)
    _save_challenge(vDb, vDev, vOpts.challenge, "reg", _rp_id(sOrg))
    return json.loads(options_to_json(vOpts))


def register_verify(vDb, vUser: dict, sDevTok: str | None, vCredential: dict) -> None:
    vDev, _ = _device_with_user(vDb, sDevTok, vUser["IUSERID"])
    bChal, sRp = _take_challenge(vDb, vDev, "reg")
    try:
        vRes = verify_registration_response(credential=vCredential, expected_challenge=bChal, expected_rp_id=sRp,
                                            expected_origin=allowed_origins(), require_user_verification=True)
    except Exception as vErr:  # noqa: BLE001 - pesan teknis disederhanakan untuk pengguna
        raise AuthError(400, "Fingerprint could not be verified. Please try again.") from vErr
    vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]}, {"$set": {
        "VPKCRED": bytes_to_base64url(vRes.credential_id), "VPKKEY": bytes_to_base64url(vRes.credential_public_key),
        "IPKSIGN": vRes.sign_count, "DPKSET": now_utc()}})
    write_audit(vDb, vUser["IUSERID"], "PASSKEY_ON", "DEVICE", vDev["IDEVID"])


def remove(vDb, vUser: dict, sDevTok: str | None) -> None:
    vDev, _ = _device_with_user(vDb, sDevTok, vUser["IUSERID"])
    vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]},
                             {"$unset": {"VPKCRED": "", "VPKKEY": "", "IPKSIGN": "", "DPKSET": "", "DPKUSED": ""}})
    write_audit(vDb, vUser["IUSERID"], "PASSKEY_OFF", "DEVICE", vDev["IDEVID"])


# =========================
# MASUK
# =========================
def login_options(vDb, sDevTok: str | None, sOrigin: str | None) -> dict:
    vDev, _ = _device_with_user(vDb, sDevTok)
    if not passkey_status(vDev):
        raise AuthError(400, "Fingerprint sign-in is off on this device.", {"NoPasskey": True})
    sOrg = pick_origin(sOrigin)
    vOpts = generate_authentication_options(
        rp_id=_rp_id(sOrg), timeout=nCHAL_MIN * 60000, user_verification=UserVerificationRequirement.REQUIRED,
        allow_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(vDev["VPKCRED"]))])
    _save_challenge(vDb, vDev, vOpts.challenge, "auth", _rp_id(sOrg))
    return json.loads(options_to_json(vOpts))


def login_verify(vDb, sDevTok: str | None, vCredential: dict, sIp: str | None) -> tuple[dict, str]:
    vDev, vUser = _device_with_user(vDb, sDevTok)
    if not passkey_status(vDev):
        raise AuthError(400, "Fingerprint sign-in is off on this device.", {"NoPasskey": True})
    if vUser.get("BMUSTCHGPW") == "Y":
        raise AuthError(401, "Sign in with your password.", {"NeedPassword": True})
    bChal, sRp = _take_challenge(vDb, vDev, "auth")
    if (vCredential or {}).get("id") != vDev["VPKCRED"]:
        raise AuthError(400, "This fingerprint key does not belong to this device.")
    try:
        vRes = verify_authentication_response(
            credential=vCredential, expected_challenge=bChal, expected_rp_id=sRp, expected_origin=allowed_origins(),
            credential_public_key=base64url_to_bytes(vDev["VPKKEY"]),
            credential_current_sign_count=vDev.get("IPKSIGN") or 0, require_user_verification=True)
    except Exception as vErr:  # noqa: BLE001
        raise AuthError(400, "Fingerprint could not be verified. Use your PIN.") from vErr
    dNow = now_utc()
    vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]}, {"$set": {
        "IPKSIGN": vRes.new_sign_count, "DPKUSED": dNow, "DLASTUSED": dNow, "VLASTIP": sIp, "IPINFAIL": 0}})
    sSession = _start_session(vDb, vUser)
    write_audit(vDb, vUser["IUSERID"], "LOGIN_PASSKEY", "USER", vUser["IUSERID"], {"Device": vDev["IDEVID"]})
    return vUser, sSession
