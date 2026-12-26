# =========================
# SALIN DATA PRODUCTION (DBMYFIN) -> DEV (DVMYFIN), UNTUK TES DI LAPTOP
# - Production hanya DIBACA (tidak ada yang diubah di DBMYFIN)
# - Isi DVMYFIN dicadangkan dulu ke backend/backup/dev_sebelum_salin_<waktu>.jsonl.zip, lalu DIHAPUS dan diganti
# - Data rahasia TIDAK ikut:
#     password   -> diganti password tes yang Anda ketik saat skrip berjalan (sama untuk semua user, hanya di DEV)
#     PIN        -> dikosongkan (buat lagi di localhost bila perlu)
#     sesi login, kunci gagal login, OTP reset password, perangkat tepercaya -> dikosongkan / tidak disalin
# - Email user tetap (dipakai untuk OTP lupa password di localhost)
# - Tanggal tes (TEST_TODAY) tetap dari .env laptop
# Jalankan dari folder backend (memakai MONGODB_URI di .env; cluster yang sama untuk DBMYFIN & DVMYFIN):
#     python -m scripts.copy_prod_to_dev
# =========================
import getpass
import io
import sys
import zipfile
from datetime import datetime
from pathlib import Path

from bson import json_util
from pymongo import MongoClient

sSRC, sDST = "DBMYFIN", "DVMYFIN"
sPREFIX = "MYFFAFIN_"
aSKIP = {"MYFFAFIN_TXNOTPS", "MYFFAFIN_TXNDEVICES"}  # kode OTP & perangkat tepercaya: tidak disalin
nBATCH = 500


def _clean_user(pUser: dict, sHash: str) -> dict:
    return dict(pUser, VPASSHASH=sHash, VPINHASH=None, DPINSET=None, AACTIVEJTI=[], IFAILCNT=0,
                DLOCKUNTIL=None, IOTPFAIL=0, DOTPLOCK=None, BMUSTCHGPW="N", DTMPPWEXP=None)


def _backup_dev(pDst, aCols: list[str]) -> Path:
    vDir = Path(__file__).resolve().parent.parent / "backup"
    vDir.mkdir(exist_ok=True)
    vPath = vDir / f"dev_sebelum_salin_{datetime.now():%Y%m%d_%H%M%S}.jsonl.zip"
    with zipfile.ZipFile(vPath, "w", zipfile.ZIP_DEFLATED) as vZip:
        for sCol in aCols:
            vBuf = io.StringIO()
            for d in pDst[sCol].find():
                vBuf.write(json_util.dumps(d) + "\n")
            vZip.writestr(f"{sCol}.jsonl", vBuf.getvalue())
    return vPath


def copy(pClient, sPassword: str, pLog=print) -> dict:
    """Inti penyalinan (dipisah agar bisa diuji). Mengembalikan {collection: jumlah dokumen}."""
    from core.security import hash_secret
    vSrc, vDst = pClient[sSRC], pClient[sDST]
    aSrcCols = sorted(c for c in vSrc.list_collection_names() if c.startswith(sPREFIX) and c not in aSKIP)
    aDstCols = sorted(c for c in vDst.list_collection_names() if c.startswith(sPREFIX))
    vBackup = _backup_dev(vDst, aDstCols)
    pLog(f"  Cadangan DEV lama: {vBackup}")
    sHash = hash_secret(sPassword)
    vCount = {}
    for sCol in sorted(set(aDstCols) | set(aSrcCols)):
        vDst[sCol].delete_many({})
    for sCol in aSrcCols:
        aBuf, n = [], 0
        for d in vSrc[sCol].find():
            if sCol == "MYFFAFIN_MSTUSERS":
                d = _clean_user(d, sHash)
            aBuf.append(d)
            if len(aBuf) >= nBATCH:
                vDst[sCol].insert_many(aBuf)
                n += len(aBuf)
                aBuf = []
        if aBuf:
            vDst[sCol].insert_many(aBuf)
            n += len(aBuf)
        # index ikut disalin (nama & unique sama seperti production)
        for sName, vIx in vSrc[sCol].index_information().items():
            if sName == "_id_":
                continue
            vOpt = {k: v for k, v in vIx.items() if k in ("unique", "sparse", "expireAfterSeconds", "partialFilterExpression")}
            try:
                vDst[sCol].create_index(vIx["key"], name=sName, **vOpt)
            except Exception as vErr:  # noqa: BLE001 - index beda definisi tidak menghentikan salinan
                pLog(f"  ! index {sCol}.{sName}: {vErr}")
        vCount[sCol] = n
        pLog(f"  {sCol:28s} {n:6d} dokumen")
    return vCount


def main() -> int:
    from core.security import check_password_policy
    from core.settings import get_settings
    vSet = get_settings()
    if vSet.MONGODB_DB != sDST:
        print(f"DITOLAK: jalankan dengan MONGODB_DB={sDST} di .env laptop (sekarang {vSet.MONGODB_DB}).")
        return 1
    vClient = MongoClient(vSet.MONGODB_URI)
    aNames = vClient.list_database_names()
    if sSRC not in aNames:
        print(f"DITOLAK: database {sSRC} tidak ditemukan di cluster ini.")
        return 1
    vSrc = vClient[sSRC]
    print(f"Sumber  : {sSRC} (hanya dibaca)")
    print(f"Tujuan  : {sDST} (isi lama dicadangkan lalu DIGANTI)")
    print("Tidak disalin: password asli, PIN, sesi login, OTP, perangkat tepercaya.\n")
    for c in sorted(c for c in vSrc.list_collection_names() if c.startswith(sPREFIX) and c not in aSKIP):
        print(f"  {c:28s} {vSrc[c].estimated_document_count():6d} dokumen")
    if input(f"\nGanti SEMUA isi {sDST} dengan data di atas? Ketik SALIN: ").strip() != "SALIN":
        print("Dibatalkan.")
        return 1
    while True:
        sPw = getpass.getpass("Password tes untuk semua user di DEV (tidak tampil saat diketik): ")
        aErr = check_password_policy(sPw)
        if aErr:
            print("  " + aErr[0])
            continue
        if getpass.getpass("Ulangi password tes: ") != sPw:
            print("  Password tidak sama.")
            continue
        break
    print()
    vCount = copy(vClient, sPw)
    print(f"\nSelesai: {sum(vCount.values())} dokumen disalin ke {sDST}.")
    print("Login di localhost: username / email seperti biasa + password tes tadi. PIN perlu dibuat lagi.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
