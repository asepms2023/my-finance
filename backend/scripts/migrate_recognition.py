# =========================
# MIGRASI SEKALI JALAN: aturan pengakuan tagihan "bayar lebih awal"
# - Mengisi field baru pada jadwal lama
# - Menghitung ulang Debt Expense: dipecah per pembayaran lebih awal, sisa di tanggal jatuh tempo
# Aman dijalankan berulang. Bisa untuk DVMYFIN maupun DBMYFIN.
# Jalankan dari folder backend:  python -m scripts.migrate_recognition
# =========================
import sys

from core.database import get_db
from core.settings import get_settings
from services.installment.installment_service import _sync_recognition


def main() -> int:
    vDb = get_db()
    print(f"Database: {get_settings().MONGODB_DB}")
    vCol = vDb["MYFFAFIN_TXNSCHEDS"]
    nFill = 0
    for v in vCol.find({"DRECOGDT": {"$exists": False}},
                       {"ISCHEDID": 1, "DDUEDATE": 1, "VPERIODCD": 1, "DRECOGDT": 1}):
        vCol.update_one({"ISCHEDID": v["ISCHEDID"]}, {"$set": {
            "DRECOGDT": v.get("DRECOGDT") or v["DDUEDATE"], "BEARLYPAY": "N"}})
        nFill += 1
    aPaid = vDb["MYFFAFIN_TXNSCHEDS"].distinct("ISCHEDID", {"VCONFSTAT": "CONFIRMED", "BHISTORIC": {"$ne": "Y"}})
    for iSchedId in aPaid:
        _sync_recognition(vDb, iSchedId)
    nEarly = vCol.count_documents({"BEARLYPAY": "Y"})
    print(f"Selesai: {nFill} jadwal lama dilengkapi, {len(aPaid)} tagihan terkonfirmasi dihitung ulang, "
          f"{nEarly} punya pembayaran lebih awal.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
