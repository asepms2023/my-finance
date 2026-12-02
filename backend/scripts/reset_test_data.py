# =========================
# RESET DATA UJI - HANYA UNTUK DATABASE LAPTOP (DVMYFIN)
# Menghapus semua data keuangan (dompet, transaksi, transfer, cicilan, pembayaran, ringkasan,
# periode, audit) dan mengosongkan go-live. Akun user, kategori, dan pengaturan TIDAK dihapus.
# Jalankan dari folder backend:  python -m scripts.reset_test_data
# =========================
import sys

from core.database import get_db
from core.settings import get_settings

aCOLLECTIONS = [
    "MYFFAFIN_MSTWALLETS", "MYFFAFIN_TXNTRANS", "MYFFAFIN_TXNTRANSFRS", "MYFFAFIN_MSTINSTALLS",
    "MYFFAFIN_TXNSCHEDS", "MYFFAFIN_TXNPAYMENTS", "MYFFAFIN_MSTGOALS", "MYFFAFIN_TXNGOALTRXS",
    "MYFFAFIN_TXNPLANS", "MYFFAFIN_HISSNAPS", "MYFFAFIN_MSTPERIODS", "MYFFAFIN_MSTRECURS",
    "MYFFAFIN_TXNRECURS", "MYFFAFIN_TXNSPLITS", "MYFFAFIN_TXNRECONS", "MYFFAFIN_LOGNOTIFS", "MYFFAFIN_LOGAUDITS",
]


def main() -> int:
    sDb = get_settings().MONGODB_DB
    if sDb != "DVMYFIN":
        print(f"DITOLAK: skrip ini hanya untuk DVMYFIN (sekarang {sDb}).")
        return 1
    vDb = get_db()
    for sCol in aCOLLECTIONS:
        print(f"  {sCol:24s} {vDb[sCol].count_documents({})} dokumen")
    if input(f"\nHapus SEMUA data di atas dari {sDb}? Ketik YES: ").strip() != "YES":
        print("Dibatalkan.")
        return 1
    for sCol in aCOLLECTIONS:
        vDb[sCol].delete_many({})
    vDb["MYFFAFIN_MSTCONFIGS"].update_one({"IUSERID": 0}, {"$set": {"DGOLIVE": None, "BSETUPDONE": "N"}})
    print("Selesai. Akun user, kategori & pengaturan tetap ada. Isi ulang Go-live di Initial Setup.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
