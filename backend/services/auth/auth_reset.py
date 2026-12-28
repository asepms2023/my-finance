# =========================
# LUPA PASSWORD: kode OTP lewat email -> token reset -> password baru (BRD 5.4)
# =========================
import secrets
from datetime import timedelta
from html import escape

from pymongo import ReturnDocument

from core.audit import write_audit
from core.auth_deps import as_aware
from core.mailer import MailError, send_mail
from core.security import generate_otp, hash_secret, sha256_hex, verify_secret
from core.sequence import next_seq
from core.timeutil import now_utc, to_wib
from services.auth.auth_service import (
    _revoke_devices,
    AuthError, nOTP_LOCK_HOURS, nOTP_MAX_FAIL, nOTP_RESEND_SECONDS, nOTP_VALID_MINUTES, nRESET_TOKEN_MINUTES, sCOL_OTPS,
    sCOL_USERS, validate_new_password,
)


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

    from services.notify.notify_service import bilingual
    sName = escape(vUser.get("VDISPNAME") or vUser["VUSERNAME"])

    def part(sLang):
        bId = sLang == "ID"
        sHi = f"{'Halo' if bId else 'Hi'} {sName},"
        sLead = "Kode reset password myfinaa kamu:" if bId else "Your myfinaa password reset code is:"
        sNote = (f"Kode berlaku {nOTP_VALID_MINUTES} menit. Kalau kamu nggak memintanya, abaikan saja email ini."
                 if bId else f"The code is valid for {nOTP_VALID_MINUTES} minutes. "
                 "If you did not request this, you can ignore this email.")
        return ([sHi, "", f"{sLead} {sOtp}", "", sNote],
                f"<p>{sHi}</p><p>{sLead}</p><p style='font-size:28px;font-weight:bold;letter-spacing:6px;"
                f"color:#1E3A5F;font-style:normal'>{sOtp}</p><p>{sNote}</p>")

    sText, sHtml = bilingual(part)
    try:
        send_mail(sEmail, "myfinaa · Kode reset password / Password reset code", sText, sHtml)
    except MailError as vError:
        # Respons tetap sama dengan email yang tidak terdaftar, supaya orang lain tidak bisa menebak email mana
        # yang punya akun. Kegagalan dicatat di log aktivitas (OTP_EMAIL_FAILED) untuk ditelusuri pemilik.
        write_audit(vDb, vUser["IUSERID"], "OTP_EMAIL_FAILED", "USER", vUser["IUSERID"], {"Error": str(vError)[:120]})
        return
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
    validate_new_password(sNew)

    vDb[sCOL_USERS].update_one({"IUSERID": vOtp["IUSERID"]}, {"$set": {
        "VPASSHASH": hash_secret(sNew),
        "IOTPFAIL": 0, "DOTPLOCK": None,
        "IFAILCNT": 0, "DLOCKUNTIL": None,
        "BMUSTCHGPW": "N", "DTMPPWEXP": None,
        "AACTIVEJTI": [],  # semua perangkat logout
        "DUPDATED": now_utc(),
    }})
    vDb[sCOL_OTPS].update_one({"IOTPID": vOtp["IOTPID"]}, {"$set": {"BUSED": "Y"}})
    _revoke_devices(vDb, vOtp["IUSERID"], "PASSWORD_RESET")
    write_audit(vDb, vOtp["IUSERID"], "PASSWORD_RESET_OTP", "USER", vOtp["IUSERID"])
