# =========================
# RESET PERIODE - HANYA UNTUK DATABASE LAPTOP (DVMYFIN)
# Menghapus semua dokumen MYFFAFIN_MSTPERIODS; periode akan dibuat ulang otomatis
# dari tanggal mulai (ISTARTDAY) saat aplikasi dibuka. Ringkasan historis, dompet, dan
# transaksi tidak dihapus.
# Jalankan dari folder backend:  python -m scripts.reset_periods
# =========================
import sys

from core.database import get_db
from core.settings import get_settings


def main() -> int:
    sDb = get_settings().MONGODB_DB
    if sDb != "DVMYFIN":
        print(f"DITOLAK: skrip ini hanya untuk DVMYFIN (sekarang {sDb}).")
        return 1
    vDb = get_db()
    nCount = vDb["MYFFAFIN_MSTPERIODS"].count_documents({})
    if input(f"Hapus {nCount} periode di {sDb}? Ketik YES: ").strip() != "YES":
        print("Dibatalkan.")
        return 1
    vDb["MYFFAFIN_MSTPERIODS"].delete_many({})
    print("Selesai. Buka aplikasi (Period Closing) agar periode dibuat ulang.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
