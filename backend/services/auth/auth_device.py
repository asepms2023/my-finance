# =========================
# PERANGKAT TEPERCAYA + LOGIN PIN (Des 2026)
# - Kepercayaan berdasarkan PERANGKAT (bukan IP): saat login dengan password dan "Percayai perangkat ini" dicentang,
#   server memberi kunci perangkat acak (cookie httpOnly MYF_DEVICE). Di database hanya disimpan hash SHA-256-nya.
# - Satu PIN 6 digit per akun (bcrypt), berlaku di semua perangkat tepercaya. PIN hanya bisa dipakai bersama kunci
#   perangkat yang masih aktif. Salah 5 kali -> kepercayaan perangkat itu dicabut, wajib password.
# - Dicabut otomatis: ganti password, password direset pasangan, keluar dari semua perangkat, 90 hari tidak dipakai.
# - IP hanya dicatat sebagai informasi (ditampilkan disamarkan).
# Koleksi: MYFFAFIN_TXNDEVICES { IDEVID, IUSERID, VTOKHASH, VNAME, VLASTIP, DCREATED, DLASTUSED, IPINFAIL,
#          VSTATUS ACTIVE|REVOKED, VREVOKERSN, DREVOKED }
# =========================
import hashlib
import re
import secrets
from datetime import timedelta

from core.audit import write_audit
from core.auth_deps import as_aware
from core.security import hash_secret, verify_secret
from core.sequence import next_seq
from core.settings import get_settings
from core.timeutil import now_utc, wib_date
from services.auth.auth_service import AuthError, _start_session, sCOL_USERS

sCOL_DEV = "MYFFAFIN_TXNDEVICES"
sDEVICE_COOKIE = "MYF_DEVICE"
nTRUST_DAYS = 90       # tidak dipakai selama ini -> dicabut otomatis
nPIN_MAX_FAIL = 5
reSEQ_UP = "0123456789012345"
reSEQ_DOWN = "9876543210987654"


def device_cookie_params() -> dict:
    return {"key": sDEVICE_COOKIE, "httponly": True, "secure": get_settings().APP_ENV == "production",
            "samesite": "strict", "path": "/api/auth", "max_age": nTRUST_DAYS * 86400}


def _hash(sToken: str) -> str:
    return hashlib.sha256(sToken.encode("utf-8")).hexdigest()


def device_name(sUa: str | None) -> str:
    """Nama perangkat yang mudah dikenali dari User-Agent, mis. 'Chrome di Android'."""
    s = sUa or ""
    sBrowser = ("Edge" if "Edg/" in s else "Samsung Internet" if "SamsungBrowser" in s else "Opera" if "OPR/" in s
                else "Firefox" if "Firefox/" in s else "Chrome" if ("Chrome/" in s or "CriOS" in s)
                else "Safari" if "Safari/" in s else "Browser")
    sOs = ("Android" if "Android" in s else "iPhone" if "iPhone" in s else "iPad" if "iPad" in s
           else "Windows" if "Windows" in s else "Mac" if "Mac OS X" in s else "Linux" if "Linux" in s else "perangkat")
    return f"{sBrowser} · {sOs}"


def client_ip(vRequest) -> str | None:
    sFwd = vRequest.headers.get("x-forwarded-for") or vRequest.headers.get("x-real-ip")
    if sFwd:
        return sFwd.split(",")[0].strip()[:45]
    return vRequest.client.host if vRequest.client else None


def mask_ip(sIp: str | None) -> str | None:
    if not sIp:
        return None
    if "." in sIp:
        a = sIp.split(".")
        return ".".join(a[:2] + ["x", "x"]) if len(a) == 4 else sIp
    return sIp.split(":")[0] + ":…"


# =========================
# PIN
# =========================
def check_pin_rule(sPin: str) -> None:
    if not re.fullmatch(r"\d{6}", sPin or ""):
        raise AuthError(422, "PIN must be exactly 6 digits")
    if len(set(sPin)) == 1:
        raise AuthError(422, "PIN cannot be the same digit 6 times")
    if sPin in reSEQ_UP or sPin in reSEQ_DOWN:
        raise AuthError(422, "PIN cannot be a sequence like 123456")


def set_pin(vDb, vUser: dict, sPassword: str, sPin: str) -> None:
    if not verify_secret(sPassword, vUser.get("VPASSHASH")):
        raise AuthError(400, "Your password is incorrect")
    check_pin_rule(sPin)
    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]},
                               {"$set": {"VPINHASH": hash_secret(sPin), "DPINSET": now_utc()}})
    write_audit(vDb, vUser["IUSERID"], "PIN_SET", "USER", vUser["IUSERID"])


def remove_pin(vDb, vUser: dict, sPassword: str) -> None:
    if not verify_secret(sPassword, vUser.get("VPASSHASH")):
        raise AuthError(400, "Your password is incorrect")
    vDb[sCOL_USERS].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": {"VPINHASH": None, "DPINSET": None}})
    write_audit(vDb, vUser["IUSERID"], "PIN_REMOVED", "USER", vUser["IUSERID"])


def pin_info(vUser: dict) -> dict:
    d = as_aware(vUser.get("DPINSET"))
    return {"HasPin": bool(vUser.get("VPINHASH")), "PinSet": wib_date(d).isoformat() if d else None}


# =========================
# PERANGKAT
# =========================
_bIndexed = False


def _ensure_index(vDb) -> None:
    # Koleksi baru: index dibuat otomatis saat pertama dipakai (tidak perlu menjalankan init_db)
    global _bIndexed
    if _bIndexed:
        return
    try:
        vDb[sCOL_DEV].create_index("VTOKHASH", name="XFADEVIC_UK_1", unique=True)
        vDb[sCOL_DEV].create_index([("IUSERID", 1), ("VSTATUS", 1)], name="IX_TXNDEVICES_FAFIN_1")
    except Exception:  # noqa: BLE001 - index sudah ada / beda definisi: tidak menghalangi login
        pass
    _bIndexed = True


def trust_device(vDb, vUser: dict, sUa: str | None, sIp: str | None) -> str:
    """Daftarkan perangkat ini sebagai tepercaya; kembalikan kunci perangkat (untuk cookie)."""
    _ensure_index(vDb)
    sToken = secrets.token_urlsafe(32)
    dNow = now_utc()
    iId = next_seq(vDb, "SE_TXNDEVICES")
    vDb[sCOL_DEV].insert_one({"IDEVID": iId, "IUSERID": vUser["IUSERID"], "VTOKHASH": _hash(sToken),
                              "VNAME": device_name(sUa), "VLASTIP": sIp, "DCREATED": dNow, "DLASTUSED": dNow,
                              "IPINFAIL": 0, "VSTATUS": "ACTIVE"})
    write_audit(vDb, vUser["IUSERID"], "DEVICE_TRUSTED", "DEVICE", iId, {"Name": device_name(sUa)})
    return sToken


def _revoke(vDb, vFilter: dict, sReason: str) -> int:
    r = vDb[sCOL_DEV].update_many(dict(vFilter, VSTATUS="ACTIVE"),
                                  {"$set": {"VSTATUS": "REVOKED", "VREVOKERSN": sReason, "DREVOKED": now_utc()}})
    return r.modified_count


def revoke_all(vDb, iUserId: int, sReason: str) -> int:
    return _revoke(vDb, {"IUSERID": iUserId}, sReason)


def revoke_one(vDb, vUser: dict, iDevId: int) -> None:
    if not _revoke(vDb, {"IUSERID": vUser["IUSERID"], "IDEVID": iDevId}, "USER"):
        raise AuthError(404, "Device not found")
    write_audit(vDb, vUser["IUSERID"], "DEVICE_REVOKED", "DEVICE", iDevId)


def _active_device(vDb, sToken: str | None) -> dict | None:
    if not sToken:
        return None
    vDev = vDb[sCOL_DEV].find_one({"VTOKHASH": _hash(sToken), "VSTATUS": "ACTIVE"})
    if not vDev:
        return None
    dLast = as_aware(vDev.get("DLASTUSED"))
    if dLast and now_utc() - dLast > timedelta(days=nTRUST_DAYS):
        _revoke(vDb, {"IDEVID": vDev["IDEVID"]}, "EXPIRED")
        return None
    return vDev


def list_devices(vDb, vUser: dict, sToken: str | None) -> list[dict]:
    sMine = _hash(sToken) if sToken else None
    aOut = []
    for v in vDb[sCOL_DEV].find({"IUSERID": vUser["IUSERID"], "VSTATUS": "ACTIVE"}).sort("DLASTUSED", -1):
        dLast = as_aware(v.get("DLASTUSED"))
        nIdle = (now_utc() - dLast).days if dLast else 0
        aOut.append({"DeviceId": v["IDEVID"], "Name": v.get("VNAME"), "LastUsed": dLast.isoformat() if dLast else None,
                     "LastIp": mask_ip(v.get("VLASTIP")),
                     "Since": as_aware(v["DCREATED"]).isoformat() if v.get("DCREATED") else None,
                     "IsThis": v.get("VTOKHASH") == sMine, "IdleDays": nIdle, "HasPasskey": bool(v.get("VPKCRED")),
                     "ExpiresInDays": max(0, nTRUST_DAYS - nIdle)})
    return aOut


# =========================
# LOGIN PIN (tanpa sesi)
# =========================
def pin_status(vDb, sToken: str | None) -> dict:
    """Untuk layar login: apakah perangkat ini bisa masuk dengan PIN, dan atas nama siapa."""
    vDev = _active_device(vDb, sToken)
    if not vDev:
        return {"Available": False}
    vUser = vDb[sCOL_USERS].find_one({"IUSERID": vDev["IUSERID"], "BACTIVE": "Y"})
    if not vUser or not vUser.get("VPINHASH") or vUser.get("BMUSTCHGPW") == "Y":
        return {"Available": False, "Trusted": bool(vUser)}
    return {"Available": True, "DisplayName": vUser.get("VDISPNAME") or vUser["VUSERNAME"],
            "Username": vUser["VUSERNAME"], "TriesLeft": nPIN_MAX_FAIL - (vDev.get("IPINFAIL") or 0),
            "HasPasskey": bool(vDev.get("VPKCRED"))}


def pin_login(vDb, sToken: str | None, sPin: str, sIp: str | None) -> tuple[dict, str]:
    vDev = _active_device(vDb, sToken)
    if not vDev:
        raise AuthError(401, "This device is no longer trusted. Sign in with your password.", {"NeedPassword": True})
    vUser = vDb[sCOL_USERS].find_one({"IUSERID": vDev["IUSERID"], "BACTIVE": "Y"})
    if not vUser or not vUser.get("VPINHASH") or vUser.get("BMUSTCHGPW") == "Y":
        raise AuthError(401, "Sign in with your password.", {"NeedPassword": True})
    if not verify_secret(sPin or "", vUser["VPINHASH"]):
        nFail = (vDev.get("IPINFAIL") or 0) + 1
        if nFail >= nPIN_MAX_FAIL:
            _revoke(vDb, {"IDEVID": vDev["IDEVID"]}, "PIN_FAIL")
            write_audit(vDb, vUser["IUSERID"], "DEVICE_REVOKED_PIN_FAIL", "DEVICE", vDev["IDEVID"])
            raise AuthError(401, "Wrong PIN 5 times. This device is no longer trusted: sign in with your password.",
                            {"NeedPassword": True})
        vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]}, {"$set": {"IPINFAIL": nFail}})
        raise AuthError(401, f"Wrong PIN. {nPIN_MAX_FAIL - nFail} tries left, then you must sign in with your password.",
                        {"TriesLeft": nPIN_MAX_FAIL - nFail})
    vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]},
                             {"$set": {"IPINFAIL": 0, "DLASTUSED": now_utc(), "VLASTIP": sIp}})
    sSession = _start_session(vDb, vUser)
    write_audit(vDb, vUser["IUSERID"], "LOGIN_PIN", "USER", vUser["IUSERID"], {"Device": vDev["IDEVID"]})
    return vUser, sSession


def touch(vDb, sToken: str | None, sIp: str | None) -> None:
    """Perangkat tepercaya dipakai login dengan password: catat waktu & IP terakhir."""
    vDev = _active_device(vDb, sToken)
    if vDev:
        vDb[sCOL_DEV].update_one({"IDEVID": vDev["IDEVID"]}, {"$set": {"DLASTUSED": now_utc(), "VLASTIP": sIp,
                                                                         "IPINFAIL": 0}})
