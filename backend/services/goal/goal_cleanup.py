# =========================
# BERSIH-BERSIH GOAL YANG DIBATALKAN (job harian)
# Goal berstatus CANCELLED lebih dari 30 hari (sejak dibatalkan):
#   - Belum pernah punya riwayat uang  -> DIHAPUS bersama pos/item, agenda Persiapan, dan rencana setorannya.
#   - Pernah punya riwayat uang (setoran/tarik, transaksi atau split bill untuk itemnya)
#       -> TIDAK dihapus (laporan periode lama & tautan transaksi tetap benar), tapi DIARSIPKAN:
#          tidak tampil lagi di daftar Savings Goals (termasuk "Tampilkan yang dibatalkan").
#          Halaman detailnya tetap bisa dibuka dari tautan transaksi.
# Goal yang selesai (DONE) tidak pernah disentuh.
# Diaktifkan lagi sebelum 30 hari -> tanggal batal dihapus, hitungan ulang dari awal bila dibatalkan lagi.
# =========================
from datetime import timedelta

from core.audit import write_audit
from core.timeutil import now_utc

nKEEP_DAYS = 30
sCOL_G = "MYFFAFIN_MSTGOALS"


def _has_money(pDb, iGoal: int, aItems: list) -> bool:
    if pDb["MYFFAFIN_TXNGOALTRXS"].find_one({"IGOALID": iGoal}, {"_id": 1}):
        return True
    vRef = {"$or": [{"IGOALID": iGoal}] + ([{"IGITEMID": {"$in": aItems}}] if aItems else [])}
    for sCol in ("MYFFAFIN_TXNTRANS", "MYFFAFIN_TXNSPLITS"):
        if pDb[sCol].find_one(vRef, {"_id": 1}):
            return True
    return False


def purge_cancelled(pDb) -> dict:
    dLimit = now_utc() - timedelta(days=nKEEP_DAYS)
    aDel, aArc = [], []
    for g in pDb[sCOL_G].find({"VSTATUS": "CANCELLED", "BARCHIVED": {"$ne": "Y"}}):
        dCancel = g.get("DCANCELLED") or g.get("DUPDATED")  # goal lama: tanggal ubah terakhir = saat dibatalkan
        if not dCancel or dCancel > dLimit:
            continue
        iGoal = g["IGOALID"]
        aItems = [n["IITEMID"] for n in pDb["MYFFAFIN_MSTGOALITEMS"].find({"IGOALID": iGoal}, {"IITEMID": 1})]
        if _has_money(pDb, iGoal, aItems):
            pDb[sCOL_G].update_one({"IGOALID": iGoal}, {"$set": {"BARCHIVED": "Y", "DUPDATED": now_utc()}})
            write_audit(pDb, 0, "GOAL_ARCHIVED", "GOAL", iGoal, {"Name": g.get("VGOALNM"), "Days": nKEEP_DAYS})
            aArc.append(iGoal)
        else:
            pDb["MYFFAFIN_MSTGOALITEMS"].delete_many({"IGOALID": iGoal})
            pDb["MYFFAFIN_TXNGOALAGENDA"].delete_many({"IGOALID": iGoal})
            pDb[sCOL_G].delete_one({"IGOALID": iGoal})
            write_audit(pDb, 0, "GOAL_PURGED", "GOAL", iGoal, {"Name": g.get("VGOALNM"), "Days": nKEEP_DAYS})
            aDel.append(iGoal)
    return {"Deleted": aDel, "Archived": aArc}
