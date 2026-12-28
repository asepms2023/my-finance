# =========================
# GOAL BERULANG (IREPEATM = tiap N bulan, mis. premi asuransi per 3/6/12 bulan)
# Setelah periode tenggat (VDEADPRD) lewat, tenggat otomatis maju N bulan (berkali-kali bila perlu).
# Saldo goal tidak diubah: sisa siklus lalu terbawa sehingga setoran siklus berikutnya lebih ringan.
# Bila di siklus yang baru lewat tidak ada pembayaran (tarik "Dipakai" atau transaksi yang tertaut ke goal),
# goal ditandai BLASTUNPAID supaya kartu goal menampilkan peringatan.
# Dipanggil job harian dan saat daftar goal dibuka (murah: hanya goal berulang yang tenggatnya sudah lewat).
# =========================
from core.audit import write_audit
from core.timeutil import now_utc
from services.period import period_core as pc
from services.period import period_service as prd

sCOL_G = "MYFFAFIN_MSTGOALS"


def _paid_in(pDb, iGoal: int, sFrom: str, sTo: str) -> bool:
    vPer = {"$gt": sFrom, "$lte": sTo}
    if pDb["MYFFAFIN_TXNGOALTRXS"].find_one({"IGOALID": iGoal, "VSTATUS": "ACTIVE", "VDIRECTION": "OUT",
                                             "VOUTMODE": "SPENT", "VPERIODCD": vPer}, {"_id": 1}):
        return True
    return bool(pDb["MYFFAFIN_TXNTRANS"].find_one({"IGOALID": iGoal, "VSTATUS": "ACTIVE", "VPERIODCD": vPer},
                                                   {"_id": 1}))


def roll_repeating(pDb) -> list[int]:
    sCur = prd.current_period(pDb)["VPERIODCD"]
    aOut = []
    for g in pDb[sCOL_G].find({"VSTATUS": "ACTIVE", "IREPEATM": {"$gte": 1}, "VDEADPRD": {"$lt": sCur}}):
        n = int(g["IREPEATM"])
        sOld = g["VDEADPRD"]
        sNew = sOld
        while sNew < sCur:
            sNew = pc.add_months(sNew, n)
        bPaid = _paid_in(pDb, g["IGOALID"], pc.add_months(sOld, -n), sOld)
        pDb[sCOL_G].update_one({"IGOALID": g["IGOALID"]}, {"$set": {
            "VDEADPRD": sNew, "VLASTCYCLE": sOld, "BLASTUNPAID": "N" if bPaid else "Y", "DUPDATED": now_utc()}})
        write_audit(pDb, 0, "GOAL_CYCLE", "GOAL", g["IGOALID"], {"From": sOld, "To": sNew, "Paid": bPaid})
        aOut.append(g["IGOALID"])
    return aOut
