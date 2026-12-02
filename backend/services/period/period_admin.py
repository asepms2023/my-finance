# =========================
# PERIODE - perubahan batas: Geser Batas Periode (PROCMYFFAFINEDITPRD) & susun ulang saat ISTARTDAY diubah
# =========================
from datetime import date, timedelta

from core.audit import write_audit
from core.timeutil import today_wib, wib_date, wib_end_exclusive, wib_start
from services.period.period_core import (
    PeriodError, _bounds, _doc, _next_end, aDATED, add_months, current_period, get_global_config, make_label,
    nMAX_DAYS, nMIN_AUTO_DAYS, nMIN_DAYS, natural_code_for, natural_start, oldest_open_code, sCOL_CONFIGS,
    sCOL_PERIODS, ym_to_code,
)


# =========================
# GESER BATAS PERIODE (PROCMYFFAFINEDITPRD)
# =========================
def shift_boundary(pDb, pActor: dict, pCode: str, pNewEnd: date, pReason: str, pTxn) -> dict:
    pReason = (pReason or "").strip()
    if len(pReason) < 3:
        raise PeriodError(422, "Reason is required")

    vCol = pDb[sCOL_PERIODS]
    vA = vCol.find_one({"VPERIODCD": pCode})
    if not vA:
        raise PeriodError(404, "Period not found")
    vB = vCol.find_one({"DSTART": {"$gt": vA["DSTART"]}}, sort=[("DSTART", 1)])
    sOldest = oldest_open_code(pDb)

    for vP in filter(None, [vA, vB]):
        if vP["VPERIODCD"] < sOldest or vP["VSTATUS"] == "LOCKED":
            raise PeriodError(409, f"Period {vP['VLABEL']} is locked")
        if vP["VSTATUS"] != "OPEN":
            raise PeriodError(409, f"Period {vP['VLABEL']} is closed. Reopen it first.")

    # Periode sebelum go-live hanya berisi ringkasan historis; batasnya tidak boleh digeser
    # (termasuk batas dengan periode go-live, karena akan menggeser tanggal mulai periode go-live)
    vG = get_global_config(pDb)
    if vG.get("DGOLIVE") and vA["DSTART"] < vG["DGOLIVE"]:
        raise PeriodError(409, f"Period {vA['VLABEL']} is before go-live (history only); its dates cannot be changed")

    dStartA, dOldEnd = _bounds(vA)
    if pNewEnd == dOldEnd:
        raise PeriodError(422, "End date is unchanged")
    nDaysA = (pNewEnd - dStartA).days + 1
    if not nMIN_DAYS <= nDaysA <= nMAX_DAYS:
        raise PeriodError(422, f"Period length must be {nMIN_DAYS}-{nMAX_DAYS} days (now {nDaysA})")
    if vB:
        nDaysB = (wib_date(vB["DEND"]) - pNewEnd).days
        if not nMIN_DAYS <= nDaysB <= nMAX_DAYS:
            raise PeriodError(422, f"Next period length must be {nMIN_DAYS}-{nMAX_DAYS} days (now {nDaysB})")

    # Rentang tanggal yang berpindah periode
    if pNewEnd < dOldEnd:
        dFrom, dTo = pNewEnd + timedelta(days=1), dOldEnd
        sTarget = vB["VPERIODCD"] if vB else add_months(pCode, 1)
    else:
        dFrom, dTo, sTarget = dOldEnd + timedelta(days=1), pNewEnd, pCode
    vRange = {"$gte": wib_start(dFrom), "$lt": wib_end_exclusive(dTo)}
    dNewStartB = pNewEnd + timedelta(days=1)

    def work(pSession):
        aMoved = {}
        vCol.update_one({"VPERIODCD": pCode}, {"$set": {
            "DEND": wib_start(pNewEnd), "VLABEL": make_label(dStartA, pNewEnd),
            "BMANUALDT": "Y", "VDTCHGRSN": pReason}}, session=pSession)
        if vB:
            vCol.update_one({"VPERIODCD": vB["VPERIODCD"]}, {"$set": {
                "DSTART": wib_start(dNewStartB), "VLABEL": make_label(dNewStartB, wib_date(vB["DEND"])),
                "BMANUALDT": "Y", "VDTCHGRSN": pReason}}, session=pSession)
        for sColl, sField, sPrdField in aDATED:
            vRes = pDb[sColl].update_many({sField: vRange}, {"$set": {sPrdField: sTarget}}, session=pSession)
            if vRes.modified_count:
                aMoved[sColl] = vRes.modified_count
        return aMoved

    aMoved = pTxn(work)
    write_audit(pDb, pActor["IUSERID"], "PERIOD_SHIFTED", "PERIOD", None, {
        "Period": pCode, "OldEnd": dOldEnd.isoformat(), "NewEnd": pNewEnd.isoformat(),
        "Reason": pReason, "MovedTo": sTarget, "Moved": aMoved,
    })
    return {"MovedTo": sTarget, "Moved": aMoved, "From": dFrom.isoformat(), "To": dTo.isoformat()}


# =========================
# UBAH ISTARTDAY: hitung ulang periode berjalan (tanggal akhir) & semua periode setelahnya
# Periode sebelum periode berjalan tidak disentuh.
# =========================
def _first_boundary_end(pStart: date, pMinEnd: date, pStartDay: int) -> date:
    """Tanggal akhir = sehari sebelum tanggal mulai alami (ISTARTDAY baru) yang >= dMinEnd."""
    sCode = ym_to_code(pStart.year, pStart.month)
    while True:
        dEnd = natural_start(sCode, pStartDay) - timedelta(days=1)
        if dEnd >= pMinEnd:
            return dEnd
        sCode = add_months(sCode, 1)


def rebuild_from_current(pDb, pStartDay: int, pSession=None) -> dict:
    """Dipanggil di dalam transaksi setelah ISTARTDAY disimpan."""
    vCol = pDb[sCOL_PERIODS]
    vCur = current_period(pDb)
    if vCur["VSTATUS"] != "OPEN":
        raise PeriodError(409, "Current period is not open")

    dStart = wib_date(vCur["DSTART"])
    dToday = today_wib()
    # Periode masa depan cukup sampai "periode berikutnya", kecuali ada data bertanggal lebih jauh
    # (misalnya jadwal cicilan). Periode lain dibuat otomatis saat dibutuhkan.
    dCoverUntil = dToday
    vGcfg = get_global_config(pDb)
    if vGcfg.get("BSETUPDONE") != "Y" and vGcfg.get("DGOLIVE"):
        # go-live di masa depan (beserta periode sesudahnya) ikut disusun ulang
        dCoverUntil = max(dCoverUntil, wib_date(vGcfg["DGOLIVE"]) + timedelta(days=45))
    for sColl, sField, _ in aDATED:
        vLast = pDb[sColl].find_one({sField: {"$gte": vCur["DSTART"]}}, sort=[(sField, -1)])
        if vLast:
            dCoverUntil = max(dCoverUntil, wib_date(vLast[sField]))
    aOld = {v["VPERIODCD"]: _bounds(v) for v in vCol.find({"DSTART": {"$gte": vCur["DSTART"]}})}

    # Susun ulang: periode berjalan (tanggal mulai tetap) lalu periode berikutnya
    dMinEnd = max(dToday, dStart + timedelta(days=nMIN_AUTO_DAYS - 1))
    aNew = [_doc(vCur["VPERIODCD"], dStart, _first_boundary_end(dStart, dMinEnd, pStartDay))]
    while len(aNew) < 2 or wib_date(aNew[-1]["DEND"]) < dCoverUntil:
        vPrev = aNew[-1]
        dNext = wib_date(vPrev["DEND"]) + timedelta(days=1)
        sCode = max(add_months(vPrev["VPERIODCD"], 1), natural_code_for(dNext, pStartDay))
        aNew.append(_doc(sCode, dNext, _next_end(dNext, pStartDay)))

    vCol.delete_many({"DSTART": {"$gte": vCur["DSTART"]}}, session=pSession)
    vCol.insert_many(aNew, session=pSession)

    # Semua data bertanggal sejak awal periode berjalan dihitung ulang periodenya
    nMoved = 0
    for vP in aNew:
        dA, dB = _bounds(vP)
        vRange = {"$gte": wib_start(dA), "$lt": wib_end_exclusive(dB)}
        for sColl, sField, sPrdField in aDATED:
            vRes = pDb[sColl].update_many({sField: vRange, sPrdField: {"$ne": vP["VPERIODCD"]}},
                                          {"$set": {sPrdField: vP["VPERIODCD"]}}, session=pSession)
            nMoved += vRes.modified_count

    # Go-live (sebelum Finish Setup) ikut pindah ke awal periode dengan kode yang sama;
    # jika kode itu hilang (periode peralihan), ke awal periode pertama setelah tanggal go-live lama
    vG = get_global_config(pDb)
    if vG.get("BSETUPDONE") != "Y" and vG.get("DGOLIVE"):
        dGo = wib_date(vG["DGOLIVE"])
        if dGo >= dStart:
            sGoCode = next((k for k, (a, b) in aOld.items() if a <= dGo <= b), None)
            vMatch = next((v for v in aNew if v["VPERIODCD"] == sGoCode), None) or \
                next((v for v in aNew if wib_date(v["DSTART"]) >= dGo), None)
            if vMatch:
                pDb[sCOL_CONFIGS].update_one({"IUSERID": 0}, {"$set": {"DGOLIVE": vMatch["DSTART"]}},
                                             session=pSession)
                from services.wallet.wallet_service import sync_initial_open_dates
                sync_initial_open_dates(pDb, vG["DGOLIVE"], vMatch["DSTART"], pSession)

    return {
        "Old": {k: [a.isoformat(), b.isoformat()] for k, (a, b) in sorted(aOld.items())},
        "New": {v["VPERIODCD"]: [wib_date(v["DSTART"]).isoformat(), wib_date(v["DEND"]).isoformat()] for v in aNew},
        "Moved": nMoved,
    }
