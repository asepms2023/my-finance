# =========================
# LAYANAN AUTENTIKASI (BRD 5.1, 5.3, 5.4)
# Login, logout, ganti password, Reset by Partner, profil (lupa password: auth_reset.py)
# =========================
import logging
import re
from datetime import timedelta

from pymongo import ReturnDocument

from core.demo import is_demo, nDEMO_SESSIONS
from core.audit import write_audit
from core.auth_deps import as_aware
from core.security import (
    check_password_policy, create_session_token, generate_temp_password,
    hash_secret, nMAX_DEVICES, new_jti, verify_secret,
)
from core.timeutil import now_utc

vLog = logging.getLogger("myffafin")

sCOL_USERS = "MYFFAFIN_MSTUSERS"
sCOL_OTPS = "MYFFAFIN_TXNOTPS"

nLOGIN_MAX_FAIL = 5
nLOGIN_LOCK_MINUTES = 3
nOTP_VALID_MINUTES = 2
nOTP_MAX_FAIL = 5
nOTP_LOCK_HOURS = 12
nOTP_RESEND_SECONDS = 60
nRESET_TOKEN_MINUTES = 5
nTEMP_PASSWORD_HOURS = 24

sGENERIC_LOGIN_ERROR = "Invalid username/email or password"
sGENERIC_FORGOT_MSG = "If the email is registered, a code has been sent"


class AuthError(Exception):
    def __init__(self, nHttp: int, sMessage: str, aData=None):
        super().__init__(sMessage)
        self.nHttp = nHttp
        self.sMessage = sMessage
        self.aData = aData


# =========================
# UTIL
# =========================
def public_user(vUser: dict) -> dict:
    return {
        "UserId": vUser["IUSERID"],
        "Username": vUser["VUSERNAME"],
        "DisplayName": vUser.get("VDISPNAME") or vUser["VUSERNAME"],
        "EmailPrimary": vUser.get("VEMAILPRI"),
        "EmailSecondary": vUser.get("VEMAILSEC"),
        "SlotNo": vUser.get("ISLOTNO"),
        "MustChangePassword": vUser.get("BMUSTCHGPW") == "Y",
        "HasPin": bool(vUser.get("VPINHASH")),
    }


def find_user_by_identity(vDb, sIdentity: str) -> dict | None:
    sKey = sIdentity.strip().lower()
    if not sKey:
        return None
    return vDb[sCOL_USERS].find_one({
        "BACTIVE": "Y",
        "$or": [{"VUSERNAME": sKey}, {"VEMAILPRI": sKey}, {"VEMAILSEC": sKey}],
    })


def validate_new_password(sPassword: str) -> None:
    aErrors = check_password_policy(sPassword)
    if aErrors:
        raise AuthError(422, aErrors[0], {"Errors": aErrors})


def _start_session(vDb, vUser: dict) -> str:
    sJti = new_jti()
    # Simpan JTI; hanya 3 perangkat terakhir yang dipertahankan (demo: banyak pengunjung sekaligus)
    vDb[sCOL_USERS].update_one(
        {"IUSERID": vUser["IUSERID"]},
        {"$push": {"AACTIVEJTI": {"$each": [sJti], "$slice": -(nDEMO_SESSIONS if is_demo() else nMAX_DEVICES)}},
         "$set": {"DLASTACTV": now_utc()}},
    )
    return create_session_token(vUser["IUSERID"], sJti)


# =========================
# LOGIN
# =========================
def login(vDb, sIdentity: str, sPassword: str, pTrustedUserId: int | None = None) -> tuple[dict, str]:
    """pTrustedUserId: pemilik perangkat tepercaya yang dipakai login. Perangkat sendiri tidak ikut terkunci
    (orang lain yang sengaja salah password berulang kali tidak bisa mengunci pemilik dari HP-nya sendiri)."""
    vUser = find_user_by_identity(vDb, sIdentity)
    if not vUser:
        raise AuthError(401, sGENERIC_LOGIN_ERROR)
    bTrusted = pTrustedUserId is not None and pTrustedUserId == vUser["IUSERID"]

    dNow = now_utc()
    dLock = as_aware(vUser.get("DLOCKUNTIL"))
    if dLock and dLock > dNow and not bTrusted:
        nWait = int((dLock - dNow).total_seconds()) + 1
        raise AuthError(423, f"Too many failed attempts. Try again in {nWait} seconds.", {"RetryAfter": nWait})

    if not verify_secret(sPassword, vUser.get("VPASSHASH")):
        if bTrusted or is_demo():  # demo: akun dipakai bersama, salah password tidak mengunci akun
            raise AuthError(401, sGENERIC_LOGIN_ERROR)
        vAfter = vDb[sCOL_USERS].find_one_and_update(
            {"IUSERID": vUser["IUSERID"]},
            {"$inc": {"IFAILCNT": 1}},
            return_document=ReturnDocument.AFTER,
        )
        if (vAfter.get("IFAILCNT") or 0) >= nLOGIN_MAX_FAIL:
            vDb[sCOL_USERS].update_one(
                {"IUSERID": vUser["IUSERID"]},
                {"$set": {"IFAILCNT": 0, "DLOCKUNTIL": dNow + timedelta(minutes=nLOGIN_LOCK_MINUTES)}},
            )
            write_audit(vDb, vUser["IUSERID"], "LOGIN_LOCKED", "USER", vUser["IUSERID"])
            nWait = nLOGIN_LOCK_MINUTES * 60
            raise AuthError(423, f"Too many failed attempts. Try again in {nWait} seconds.", {"RetryAfter": nWait})
        raise AuthError(401, sGENERIC_LOGIN_ERROR)

    # Password sementara (Reset by Partner) berlaku 24 jam
    if vUser.get("BMUSTCHGPW") == "Y":
        dTmpExp = as_aware(vUser.get("DTMPPWEXP"))
        if dTmpExp and dTmpExp < dNow:
            raise AuthError(401, "Temporary password has expired. Ask your partner to reset it again.")

    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": {"IFAILCNT": 0, "DLOCKUNTIL": None}})
    sToken = _start_session(vDb, vUser)
    write_audit(vDb, vUser["IUSERID"], "LOGIN", "USER", vUser["IUSERID"])
    return vUser, sToken


def _revoke_devices(vDb, iUserId: int, sReason: str) -> None:
    # Perangkat tepercaya (login PIN) ikut dicabut; lihat auth_device.py
    vDb["MYFFAFIN_TXNDEVICES"].update_many(
        {"IUSERID": iUserId, "VSTATUS": "ACTIVE"},
        {"$set": {"VSTATUS": "REVOKED", "VREVOKERSN": sReason, "DREVOKED": now_utc()}})


def logout(vDb, vUser: dict, sJti: str) -> None:
    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$pull": {"AACTIVEJTI": sJti}})


def logout_all(vDb, vUser: dict) -> None:
    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": {"AACTIVEJTI": []}})
    _revoke_devices(vDb, vUser["IUSERID"], "LOGOUT_ALL")
    write_audit(vDb, vUser["IUSERID"], "LOGOUT_ALL", "USER", vUser["IUSERID"])


# =========================
# GANTI PASSWORD (termasuk wajib ganti setelah password sementara)
# =========================
def change_password(vDb, vUser: dict, sJti: str, sCurrent: str, sNew: str) -> None:
    if not verify_secret(sCurrent, vUser.get("VPASSHASH")):
        raise AuthError(400, "Current password is incorrect")
    validate_new_password(sNew)
    if sNew == sCurrent:
        raise AuthError(422, "New password must be different from the current password")

    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": {
        "VPASSHASH": hash_secret(sNew),
        "BMUSTCHGPW": "N",
        "DTMPPWEXP": None,
        "AACTIVEJTI": [sJti],  # perangkat lain logout, perangkat ini tetap login
        "DUPDATED": now_utc(),
    }})
    _revoke_devices(vDb, vUser["IUSERID"], "PASSWORD_CHANGED")
    write_audit(vDb, vUser["IUSERID"], "PASSWORD_CHANGED", "USER", vUser["IUSERID"])


# =========================
# RESET BY PARTNER (BRD 5.1)
# =========================
def reset_partner_password(vDb, vActor: dict, iTargetId: int, sMyPassword: str) -> str:
    if iTargetId == vActor["IUSERID"]:
        raise AuthError(400, "Use Change Password for your own account")
    if not verify_secret(sMyPassword, vActor.get("VPASSHASH")):
        raise AuthError(400, "Your password is incorrect")
    vTarget = vDb[sCOL_USERS].find_one({"IUSERID": iTargetId, "BACTIVE": "Y"})
    if not vTarget:
        raise AuthError(404, "User not found")

    sTemp = generate_temp_password()
    vDb[sCOL_USERS].update_one({"IUSERID": iTargetId}, {"$set": {
        "VPASSHASH": hash_secret(sTemp),
        "BMUSTCHGPW": "Y",
        "DTMPPWEXP": now_utc() + timedelta(hours=nTEMP_PASSWORD_HOURS),
        "AACTIVEJTI": [],
        "IFAILCNT": 0, "DLOCKUNTIL": None,
        "IOTPFAIL": 0, "DOTPLOCK": None,
        "DUPDATED": now_utc(),
    }})
    _revoke_devices(vDb, iTargetId, "PARTNER_RESET")
    write_audit(vDb, vActor["IUSERID"], "RESET_BY_PARTNER", "USER", iTargetId)
    return sTemp


# =========================
# UBAH PROFIL: nama tampilan & username
# (email diubah manual oleh admin langsung di database)
# =========================
reUSERNAME = re.compile(r"^[a-z0-9_.]{3,30}$")


def update_profile(vDb, vUser: dict, sDisplayName: str, sUsername: str, sCurrentPassword: str | None) -> dict:
    sDisplayName = " ".join(sDisplayName.split())
    sUsername = sUsername.strip().lower()
    if not 1 <= len(sDisplayName) <= 50:
        raise AuthError(422, "Display name must be 1-50 characters")
    if not reUSERNAME.match(sUsername):
        raise AuthError(422, "Username must be 3-30 characters: lowercase letters, numbers, dot, underscore")

    vSet = {"VDISPNAME": sDisplayName, "DUPDATED": now_utc()}
    vDetail = {}
    if sDisplayName != vUser.get("VDISPNAME"):
        vDetail["DisplayName"] = [vUser.get("VDISPNAME"), sDisplayName]

    if sUsername != vUser["VUSERNAME"]:
        # Ganti username = ganti identitas login -> wajib konfirmasi password
        if not sCurrentPassword or not verify_secret(sCurrentPassword, vUser.get("VPASSHASH")):
            raise AuthError(400, "Current password is incorrect")
        if vDb[sCOL_USERS].find_one({"VUSERNAME": sUsername, "IUSERID": {"$ne": vUser["IUSERID"]}}):
            raise AuthError(409, "Username is already taken")
        vSet["VUSERNAME"] = sUsername
        vDetail["Username"] = [vUser["VUSERNAME"], sUsername]

    if not vDetail:
        return vUser
    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": vSet})
    write_audit(vDb, vUser["IUSERID"], "PROFILE_UPDATED", "USER", vUser["IUSERID"], vDetail)
    return vDb[sCOL_USERS].find_one({"IUSERID": vUser["IUSERID"]})
