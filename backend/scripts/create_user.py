# =========================
# MEMBUAT AKUN (Asep / Anti) - dijalankan manual dari laptop
# Maksimal 2 akun aktif (slot 1 & 2).
# Jalankan dari folder backend:  python -m scripts.create_user
# Untuk database produksi: ubah MONGODB_DB=DBMYFIN di .env sementara, lalu kembalikan.
# =========================
import re
import sys
from getpass import getpass

from pymongo.errors import DuplicateKeyError, PyMongoError

from core.database import get_db
from core.security import check_password_policy, hash_secret
from core.sequence import next_seq
from core.settings import get_settings
from core.timeutil import now_utc

reEMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def ask_password(sLabel: str) -> str:
    # Python 3.14: tampilkan * untuk setiap karakter agar terlihat sudah terketik
    try:
        return getpass(sLabel, echo_char="*")
    except TypeError:
        return getpass(sLabel)
    except KeyboardInterrupt:
        print("\nDibatalkan (Ctrl+C). Tidak ada data yang disimpan.")
        sys.exit(1)


def ask(sLabel: str, bRequired: bool = True, sDefault: str = "") -> str:
    while True:
        sValue = input(f"{sLabel}{f' [{sDefault}]' if sDefault else ''}: ").strip() or sDefault
        if sValue or not bRequired:
            return sValue
        print("  Wajib diisi.")


def main() -> int:
    vCfg = get_settings()
    print(f"Database tujuan: {vCfg.MONGODB_DB} ({vCfg.APP_ENV})\n")
    vDb = get_db()
    vUsers = vDb["MYFFAFIN_MSTUSERS"]

    aUsedSlots = {v["ISLOTNO"] for v in vUsers.find({"BACTIVE": "Y"}, {"ISLOTNO": 1})}
    aFree = [n for n in (1, 2) if n not in aUsedSlots]
    if not aFree:
        print("GAGAL: sudah ada 2 akun aktif (maksimal 2).")
        return 1

    sUsername = ask("Username (huruf kecil, tanpa spasi)").lower()
    if not re.fullmatch(r"[a-z0-9_.]{3,30}", sUsername):
        print("GAGAL: username 3-30 karakter, hanya huruf kecil, angka, titik, garis bawah.")
        return 1
    sDisplay = ask("Nama tampilan", sDefault=sUsername.capitalize())
    sEmailPri = ask("Primary email").lower()
    sEmailSec = ask("Secondary email (opsional, Enter untuk lewati)", bRequired=False).lower() or None
    for sEmail in filter(None, [sEmailPri, sEmailSec]):
        if not reEMAIL.match(sEmail):
            print(f"GAGAL: format email tidak valid: {sEmail}")
            return 1
    if sEmailSec == sEmailPri:
        print("GAGAL: secondary email tidak boleh sama dengan primary.")
        return 1
    # Email tidak boleh dipakai akun lain (primary maupun secondary)
    for sEmail in filter(None, [sEmailPri, sEmailSec]):
        if vUsers.find_one({"$or": [{"VEMAILPRI": sEmail}, {"VEMAILSEC": sEmail}]}):
            print(f"GAGAL: email {sEmail} sudah dipakai akun lain.")
            return 1

    sPayday = ask("Tanggal gajian paling lambat (1-31)", sDefault="28")
    if not sPayday.isdigit() or not 1 <= int(sPayday) <= 31:
        print("GAGAL: tanggal gajian harus 1-31.")
        return 1

    while True:
        sPassword = ask_password("Password: ")
        aErrors = check_password_policy(sPassword)
        if aErrors:
            print("  " + "; ".join(aErrors))
            continue
        if ask_password("Ulangi password: ") != sPassword:
            print("  Password tidak sama.")
            continue
        break

    dNow = now_utc()
    iUserId = next_seq(vDb, "SE_MSTUSERS")
    try:
        vUsers.insert_one({
            "IUSERID": iUserId,
            "VUSERNAME": sUsername,
            "VEMAILPRI": sEmailPri,
            "VEMAILSEC": sEmailSec,
            "VPASSHASH": hash_secret(sPassword),
            "VDISPNAME": sDisplay,
            "ISLOTNO": aFree[0],
            "IFAILCNT": 0, "DLOCKUNTIL": None,
            "IOTPFAIL": 0, "DOTPLOCK": None,
            "AACTIVEJTI": [],
            "BMUSTCHGPW": "N", "DTMPPWEXP": None,
            "DLASTACTV": None,
            "BACTIVE": "Y",
            "DCREATED": dNow, "DUPDATED": dNow,
        })
        if not vDb["MYFFAFIN_MSTCONFIGS"].find_one({"IUSERID": iUserId}):
            vDb["MYFFAFIN_MSTCONFIGS"].insert_one({
                "ICONFIGID": next_seq(vDb, "SE_MSTCONFIGS"),
                "IUSERID": iUserId,
                "IPAYDAY": int(sPayday),
                "BNOTIFEML": "Y",
                "DCREATED": dNow, "DUPDATED": dNow,
            })
    except DuplicateKeyError:
        print("GAGAL: username/email/slot sudah dipakai.")
        return 1
    except PyMongoError as vError:
        print(f"GAGAL menulis ke MongoDB: {vError}")
        return 1

    print(f"\nAkun dibuat: {sUsername} (ID {iUserId}, slot {aFree[0]}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
