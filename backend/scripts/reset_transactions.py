# =========================
# RESET TRANSAKSI SAJA
# Menghapus: Income & Expense, Transfers, Installments (kontrak, tagihan, pembayaran),
#            Savings Goals, Budgets/Plans, Recurring, Split Bill, cek saldo & snapshot Period Closing
#            (periode CLOSED dibuka lagi; LOCKED tetap)
# TIDAK dihapus: dompet (saldo kembali ke saldo awal), audit log, akun user, kategori, pengaturan,
#                go-live, ringkasan 3 periode (Initial Setup), periode
# Bisa untuk DVMYFIN maupun DBMYFIN (untuk DBMYFIN ada konfirmasi tambahan).
# Jalankan dari folder backend:  python -m scripts.reset_transactions
# =========================
import sys

from core.audit import write_audit
from core.database import get_db
from core.settings import get_settings

aCOLLECTIONS = [
    "MYFFAFIN_TXNTRANS", "MYFFAFIN_TXNTRANSFRS", "MYFFAFIN_MSTINSTALLS", "MYFFAFIN_TXNSCHEDS",
    "MYFFAFIN_TXNPAYMENTS", "MYFFAFIN_MSTGOALS", "MYFFAFIN_TXNGOALTRXS", "MYFFAFIN_TXNPLANS",
    "MYFFAFIN_MSTRECURS", "MYFFAFIN_TXNRECURS", "MYFFAFIN_TXNSPLITS", "MYFFAFIN_TXNRECONS", "MYFFAFIN_LOGNOTIFS",
]
vCLOSING_SNAPS = {"BHISTORIC": {"$ne": "Y"}}  # snapshot Period Closing (ringkasan Initial Setup tetap)


def main() -> int:
    sDb = get_settings().MONGODB_DB
    vDb = get_db()
    print(f"=== RESET TRANSAKSI di {sDb} ===")
    nTotal = 0
    for sCol in aCOLLECTIONS:
        nCount = vDb[sCol].count_documents({})
        nTotal += nCount
        print(f"  {sCol:24s} {nCount} dokumen")
    nSnaps = vDb["MYFFAFIN_HISSNAPS"].count_documents(vCLOSING_SNAPS)
    nClosed = vDb["MYFFAFIN_MSTPERIODS"].count_documents({"VSTATUS": "CLOSED"})
    nTotal += nSnaps
    print(f"  {'snapshot Period Closing':24s} {nSnaps} dokumen")
    print(f"  {'periode CLOSED -> OPEN':24s} {nClosed} periode")
    print("\nTetap ada: dompet, audit log, akun, kategori, pengaturan, go-live, ringkasan 3 periode, periode.")
    print("Saldo setiap dompet akan kembali ke saldo awal.")

    if sDb == "DBMYFIN":
        print("\nPERINGATAN: ini database PRODUKSI dan tidak ada backup otomatis.")
        if input("Ketik nama database (DBMYFIN): ").strip() != "DBMYFIN":
            print("Dibatalkan.")
            return 1
    if input("Ketik YES untuk menghapus: ").strip() != "YES":
        print("Dibatalkan.")
        return 1

    for sCol in aCOLLECTIONS:
        vDb[sCol].delete_many({})
    vDb["MYFFAFIN_HISSNAPS"].delete_many(vCLOSING_SNAPS)
    vDb["MYFFAFIN_MSTPERIODS"].update_many({"VSTATUS": "CLOSED"}, {"$set": {
        "VSTATUS": "OPEN", "ICLOSEDBY": None, "DCLOSED": None}})
    write_audit(vDb, None, "RESET_TRANSACTIONS", "DATABASE", None, {"DeletedDocuments": nTotal})
    print(f"Selesai: {nTotal} dokumen dihapus.")
    if sDb == "DBMYFIN":
        print("JANGAN LUPA: kembalikan .env ke MONGODB_DB=DVMYFIN")
    return 0


if __name__ == "__main__":
    sys.exit(main())
