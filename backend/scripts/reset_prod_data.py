# =========================
# RESET DATA PRODUKSI (DBMYFIN) - HANYA SEBELUM GO-LIVE YANG SEBENARNYA
# Menghapus semua data keuangan (dompet, transaksi, transfer, cicilan, pembayaran, goal, rencana,
# ringkasan, periode, transaksi berulang, split bill) dan mengosongkan go-live.
# TIDAK dihapus: akun user, kategori, pengaturan, audit log (ditambah catatan PROD_RESET).
# PERINGATAN: Atlas M0 tidak punya backup otomatis. Data yang dihapus TIDAK bisa dikembalikan.
#
# Cara pakai (dari folder backend):
#   1. Ubah sementara .env: MONGODB_DB=DBMYFIN
#   2. python -m scripts.reset_prod_data
#   3. Kembalikan .env: MONGODB_DB=DVMYFIN
# =========================
import sys

from core.audit import write_audit
from core.database import get_db
from core.settings import get_settings

aCOLLECTIONS = [
    "MYFFAFIN_MSTWALLETS", "MYFFAFIN_TXNTRANS", "MYFFAFIN_TXNTRANSFRS", "MYFFAFIN_MSTINSTALLS",
    "MYFFAFIN_TXNSCHEDS", "MYFFAFIN_TXNPAYMENTS", "MYFFAFIN_MSTGOALS", "MYFFAFIN_TXNGOALTRXS",
    "MYFFAFIN_TXNPLANS", "MYFFAFIN_HISSNAPS", "MYFFAFIN_MSTPERIODS", "MYFFAFIN_MSTRECURS",
    "MYFFAFIN_TXNRECURS", "MYFFAFIN_TXNSPLITS", "MYFFAFIN_TXNRECONS", "MYFFAFIN_LOGNOTIFS",
]


def main() -> int:
    sDb = get_settings().MONGODB_DB
    if sDb != "DBMYFIN":
        print(f"DITOLAK: skrip ini untuk DBMYFIN (sekarang {sDb}). Untuk laptop pakai scripts.reset_test_data.")
        return 1
    vDb = get_db()
    vCfg = vDb["MYFFAFIN_MSTCONFIGS"].find_one({"IUSERID": 0}) or {}

    print("=== RESET DATA PRODUKSI (DBMYFIN) ===")
    print("Data yang AKAN DIHAPUS PERMANEN (tidak ada backup):")
    nTotal = 0
    for sCol in aCOLLECTIONS:
        nCount = vDb[sCol].count_documents({})
        nTotal += nCount
        print(f"  {sCol:24s} {nCount} dokumen")
    print(f"\nGo-live sekarang: {vCfg.get('DGOLIVE')} | Finish Setup: {vCfg.get('BSETUPDONE')}")
    if vCfg.get("BSETUPDONE") == "Y":
        print("PERINGATAN: Initial Setup sudah selesai -> ini data keuangan SUNGGUHAN.")

    if input("\nKetik nama database (DBMYFIN): ").strip() != "DBMYFIN":
        print("Dibatalkan.")
        return 1
    if input("Ketik 'HAPUS SEMUA DATA' untuk melanjutkan: ").strip() != "HAPUS SEMUA DATA":
        print("Dibatalkan.")
        return 1

    for sCol in aCOLLECTIONS:
        vDb[sCol].delete_many({})
    vDb["MYFFAFIN_MSTCONFIGS"].update_one({"IUSERID": 0}, {"$set": {"DGOLIVE": None, "BSETUPDONE": "N"}})
    write_audit(vDb, None, "PROD_RESET", "DATABASE", None, {"DeletedDocuments": nTotal})
    print(f"Selesai: {nTotal} dokumen dihapus. Akun, kategori & pengaturan tetap ada.")
    print("JANGAN LUPA: kembalikan .env ke MONGODB_DB=DVMYFIN")
    return 0


if __name__ == "__main__":
    sys.exit(main())
