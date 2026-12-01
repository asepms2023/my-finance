# =========================
# LAYANAN AUTENTIKASI (BRD 5.1, 5.3, 5.4)
# Login, logout, ganti password, Forgot Password (OTP Gmail), Reset by Partner
# =========================
import logging
import re
import secrets
from datetime import timedelta

from pymongo import ReturnDocument

from core.audit import write_audit
from core.auth_deps import as_aware
from core.mailer import MailError, send_mail
from core.security import (
    check_password_policy, create_session_token, generate_otp, generate_temp_password,
    hash_secret, nMAX_DEVICES, new_jti, sha256_hex, verify_secret,
)
from core.sequence import next_seq
from core.timeutil import now_utc, to_wib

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
    }


def find_user_by_identity(vDb, sIdentity: str) -> dict | None:
    sKey = sIdentity.strip().lower()
    if not sKey:
        return None
    return vDb[sCOL_USERS].find_one({
        "BACTIVE": "Y",
        "$or": [{"VUSERNAME": sKey}, {"VEMAILPRI": sKey}, {"VEMAILSEC": sKey}],
    })


def _validate_new_password(sPassword: str) -> None:
    aErrors = check_password_policy(sPassword)
    if aErrors:
        raise AuthError(422, aErrors[0], {"Errors": aErrors})


def _start_session(vDb, vUser: dict) -> str:
    sJti = new_jti()
    # Simpan JTI; hanya 3 perangkat terakhir yang dipertahankan
    vDb[sCOL_USERS].update_one(
        {"IUSERID": vUser["IUSERID"]},
        {"$push": {"AACTIVEJTI": {"$each": [sJti], "$slice": -nMAX_DEVICES}},
         "$set": {"DLASTACTV": now_utc()}},
    )
    return create_session_token(vUser["IUSERID"], sJti)


# =========================
# LOGIN
# =========================
def login(vDb, sIdentity: str, sPassword: str) -> tuple[dict, str]:
    vUser = find_user_by_identity(vDb, sIdentity)
    if not vUser:
        raise AuthError(401, sGENERIC_LOGIN_ERROR)

    dNow = now_utc()
    dLock = as_aware(vUser.get("DLOCKUNTIL"))
    if dLock and dLock > dNow:
        nWait = int((dLock - dNow).total_seconds()) + 1
        raise AuthError(423, f"Too many failed attempts. Try again in {nWait} seconds.", {"RetryAfter": nWait})

    if not verify_secret(sPassword, vUser.get("VPASSHASH")):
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


def logout(vDb, vUser: dict, sJti: str) -> None:
    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$pull": {"AACTIVEJTI": sJti}})


def logout_all(vDb, vUser: dict) -> None:
    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": {"AACTIVEJTI": []}})
    write_audit(vDb, vUser["IUSERID"], "LOGOUT_ALL", "USER", vUser["IUSERID"])


# =========================
# GANTI PASSWORD (termasuk wajib ganti setelah password sementara)
# =========================
def change_password(vDb, vUser: dict, sJti: str, sCurrent: str, sNew: str) -> None:
    if not verify_secret(sCurrent, vUser.get("VPASSHASH")):
        raise AuthError(400, "Current password is incorrect")
    _validate_new_password(sNew)
    if sNew == sCurrent:
        raise AuthError(422, "New password must be different from the current password")

    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": {
        "VPASSHASH": hash_secret(sNew),
        "BMUSTCHGPW": "N",
        "DTMPPWEXP": None,
        "AACTIVEJTI": [sJti],  # perangkat lain logout, perangkat ini tetap login
        "DUPDATED": now_utc(),
    }})
    write_audit(vDb, vUser["IUSERID"], "PASSWORD_CHANGED", "USER", vUser["IUSERID"])


# =========================
# FORGOT PASSWORD - LANGKAH 1: KIRIM OTP
# =========================
def request_otp(vDb, sEmail: str) -> None:
    sEmail = sEmail.strip().lower()
    vUser = vDb[sCOL_USERS].find_one({"BACTIVE": "Y", "$or": [{"VEMAILPRI": sEmail}, {"VEMAILSEC": sEmail}]})
    if not vUser:
        return  # respons tetap generik

    dNow = now_utc()
    dOtpLock = as_aware(vUser.get("DOTPLOCK"))
    if dOtpLock and dOtpLock > dNow:
        sUntil = to_wib(dOtpLock).strftime("%d %b %Y %H:%M WIB")
        raise AuthError(423, f"Password reset is locked until {sUntil}. Ask your partner to reset your password.")

    vLast = vDb[sCOL_OTPS].find_one({"IUSERID": vUser["IUSERID"]}, sort=[("DCREATED", -1)])
    if vLast:
        nElapsed = (dNow - as_aware(vLast["DCREATED"])).total_seconds()
        if nElapsed < nOTP_RESEND_SECONDS:
            nWait = int(nOTP_RESEND_SECONDS - nElapsed) + 1
            raise AuthError(429, f"Please wait {nWait} seconds before requesting a new code.", {"RetryAfter": nWait})

    # OTP lama dibatalkan
    vDb[sCOL_OTPS].update_many({"IUSERID": vUser["IUSERID"], "BUSED": "N"}, {"$set": {"BUSED": "Y"}})

    sOtp = generate_otp()
    vDb[sCOL_OTPS].insert_one({
        "IOTPID": next_seq(vDb, "SE_TXNOTPS"),
        "IUSERID": vUser["IUSERID"],
        "VTARGETEML": sEmail,
        "VOTPHASH": hash_secret(sOtp),
        "DEXPIRES": dNow + timedelta(minutes=nOTP_VALID_MINUTES),
        "BVERIFIED": "N",
        "BUSED": "N",
        "VRESETHASH": None,
        "DRESETEXP": None,
        "DCREATED": dNow,
    })

    sName = vUser.get("VDISPNAME") or vUser["VUSERNAME"]
    sText = (
        f"Hi {sName},\n\nYour MY FINANCE password reset code is: {sOtp}\n\n"
        f"The code is valid for {nOTP_VALID_MINUTES} minutes. "
        "If you did not request this, you can ignore this email.\n"
    )
    sHtml = (
        f"<p>Hi {sName},</p><p>Your MY FINANCE password reset code is:</p>"
        f"<p style='font-size:28px;font-weight:bold;letter-spacing:6px;color:#1E3A5F'>{sOtp}</p>"
        f"<p>The code is valid for {nOTP_VALID_MINUTES} minutes. "
        "If you did not request this, you can ignore this email.</p>"
    )
    try:
        send_mail(sEmail, "MY FINANCE - Password reset code", sText, sHtml)
    except MailError as vError:
        raise AuthError(503, "Email service is unavailable. Please try again later.") from vError
    write_audit(vDb, vUser["IUSERID"], "OTP_SENT", "USER", vUser["IUSERID"], {"Email": sEmail})


# =========================
# FORGOT PASSWORD - LANGKAH 2: VERIFIKASI OTP -> RESET TOKEN
# =========================
def verify_otp(vDb, sEmail: str, sOtp: str) -> str:
    sEmail = sEmail.strip().lower()
    vUser = vDb[sCOL_USERS].find_one({"BACTIVE": "Y", "$or": [{"VEMAILPRI": sEmail}, {"VEMAILSEC": sEmail}]})
    sInvalid = "Invalid or expired code"
    if not vUser:
        raise AuthError(400, sInvalid)

    dNow = now_utc()
    dOtpLock = as_aware(vUser.get("DOTPLOCK"))
    if dOtpLock and dOtpLock > dNow:
        sUntil = to_wib(dOtpLock).strftime("%d %b %Y %H:%M WIB")
        raise AuthError(423, f"Password reset is locked until {sUntil}. Ask your partner to reset your password.")

    vOtp = vDb[sCOL_OTPS].find_one(
        {"IUSERID": vUser["IUSERID"], "VTARGETEML": sEmail, "BUSED": "N", "BVERIFIED": "N"},
        sort=[("DCREATED", -1)],
    )
    # Masa berlaku dicek di kode (TTL index hanya untuk pembersihan)
    if not vOtp or as_aware(vOtp["DEXPIRES"]) < dNow:
        raise AuthError(400, sInvalid)

    if not verify_secret(sOtp.strip(), vOtp["VOTPHASH"]):
        # Hitungan salah bersifat kumulatif per akun (tidak reset saat kirim ulang)
        vAfter = vDb[sCOL_USERS].find_one_and_update(
            {"IUSERID": vUser["IUSERID"]}, {"$inc": {"IOTPFAIL": 1}}, return_document=ReturnDocument.AFTER,
        )
        nFail = vAfter.get("IOTPFAIL") or 0
        if nFail >= nOTP_MAX_FAIL:
            dLockUntil = dNow + timedelta(hours=nOTP_LOCK_HOURS)
            vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]},
                                       {"$set": {"IOTPFAIL": 0, "DOTPLOCK": dLockUntil}})
            vDb[sCOL_OTPS].update_many({"IUSERID": vUser["IUSERID"], "BUSED": "N"}, {"$set": {"BUSED": "Y"}})
            write_audit(vDb, vUser["IUSERID"], "OTP_LOCKED", "USER", vUser["IUSERID"])
            sUntil = to_wib(dLockUntil).strftime("%d %b %Y %H:%M WIB")
            raise AuthError(423, f"Too many wrong codes. Password reset is locked until {sUntil}.")
        raise AuthError(400, f"Wrong code. {nOTP_MAX_FAIL - nFail} attempt(s) left.", {"AttemptsLeft": nOTP_MAX_FAIL - nFail})

    sResetToken = secrets.token_urlsafe(32)
    vDb[sCOL_OTPS].update_one({"IOTPID": vOtp["IOTPID"]}, {"$set": {
        "BVERIFIED": "Y",
        "VRESETHASH": sha256_hex(sResetToken),
        "DRESETEXP": dNow + timedelta(minutes=nRESET_TOKEN_MINUTES),
    }})
    return sResetToken


# =========================
# FORGOT PASSWORD - LANGKAH 3: PASSWORD BARU
# =========================
def reset_password_with_token(vDb, sEmail: str, sResetToken: str, sNew: str) -> None:
    sEmail = sEmail.strip().lower()
    vOtp = vDb[sCOL_OTPS].find_one({
        "VTARGETEML": sEmail, "VRESETHASH": sha256_hex(sResetToken), "BVERIFIED": "Y", "BUSED": "N",
    })
    if not vOtp or as_aware(vOtp["DRESETEXP"]) < now_utc():
        raise AuthError(400, "Reset session has expired. Please request a new code.")
    _validate_new_password(sNew)

    vDb[sCOL_USERS].update_one({"IUSERID": vOtp["IUSERID"]}, {"$set": {
        "VPASSHASH": hash_secret(sNew),
        "IOTPFAIL": 0, "DOTPLOCK": None,
        "IFAILCNT": 0, "DLOCKUNTIL": None,
        "BMUSTCHGPW": "N", "DTMPPWEXP": None,
        "AACTIVEJTI": [],  # semua perangkat logout
        "DUPDATED": now_utc(),
    }})
    vDb[sCOL_OTPS].update_one({"IOTPID": vOtp["IOTPID"]}, {"$set": {"BUSED": "Y"}})
    write_audit(vDb, vOtp["IUSERID"], "PASSWORD_RESET_OTP", "USER", vOtp["IUSERID"])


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
