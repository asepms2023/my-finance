# =========================
# LAYANAN PERIODE (BRD 4.2 & 6.7)
# - Periode bersama berdua, default tanggal 24 -> 23 (ISTARTDAY)
# - VPERIODCD = tahun-bulan tanggal mulai; periode berikutnya selalu +1 bulan
# - Jendela koreksi: periode berjalan (t) + 3 periode sebelumnya; t-4 dst. LOCKED
# - Geser Batas Periode (PROCMYFFAFINEDITPRD) memindahkan data ke periode yang benar
# =========================
import calendar
from datetime import date, timedelta

from core.audit import write_audit
from core.timeutil import today_wib, wib_date, wib_end_exclusive, wib_start

sCOL_PERIODS = "MYFFAFIN_MSTPERIODS"
sCOL_CONFIGS = "MYFFAFIN_MSTCONFIGS"

nWINDOW_BACK = 3          # t-1, t-2, t-3 masih bisa dikoreksi
nMIN_DAYS, nMAX_DAYS = 25, 35
nMIN_AUTO_DAYS = 15       # periode otomatis minimal 15 hari (hanya terjadi saat ISTARTDAY diubah)

# Data bertanggal yang ikut pindah periode saat batas digeser: (collection, field tanggal)
aDATED = [  # (collection, field tanggal, field periode)
    ("MYFFAFIN_TXNTRANS", "DTRANSDT", "VPERIODCD"),
    ("MYFFAFIN_TXNTRANSFRS", "DTRFDT", "VPERIODCD"),
    ("MYFFAFIN_TXNPAYMENTS", "DPAYDATE", "VPERIODCD"),
    ("MYFFAFIN_TXNGOALTRXS", "DTRXDATE", "VPERIODCD"),
    ("MYFFAFIN_TXNSCHEDS", "DDUEDATE", "VPERIODCD"),   # periode tagihan (jatuh tempo)
]

aMONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


class PeriodError(Exception):
    def __init__(self, nHttp: int, sMessage: str, aData=None):
        super().__init__(sMessage)
        self.nHttp = nHttp
        self.sMessage = sMessage
        self.aData = aData


# =========================
# UTIL KODE & TANGGAL
# =========================
def code_to_ym(sCode: str) -> tuple[int, int]:
    return int(sCode[:4]), int(sCode[5:7])


def ym_to_code(nYear: int, nMonth: int) -> str:
    return f"{nYear:04d}-{nMonth:02d}"


def add_months(sCode: str, nDelta: int) -> str:
    nYear, nMonth = code_to_ym(sCode)
    nIdx = nYear * 12 + (nMonth - 1) + nDelta
    return ym_to_code(nIdx // 12, nIdx % 12 + 1)


def code_diff(sA: str, sB: str) -> int:
    """Selisih bulan sA - sB."""
    nYa, nMa = code_to_ym(sA)
    nYb, nMb = code_to_ym(sB)
    return (nYa * 12 + nMa) - (nYb * 12 + nMb)


def _day_in_month(nYear: int, nMonth: int, nDay: int) -> date:
    return date(nYear, nMonth, min(nDay, calendar.monthrange(nYear, nMonth)[1]))


def natural_start(sCode: str, nStartDay: int) -> date:
    nYear, nMonth = code_to_ym(sCode)
    return _day_in_month(nYear, nMonth, nStartDay)


def natural_code_for(dDate: date, nStartDay: int) -> str:
    """Kode periode alami (tanpa geser manual) yang memuat tanggal ini."""
    sCode = ym_to_code(dDate.year, dDate.month)
    return sCode if dDate >= natural_start(sCode, nStartDay) else add_months(sCode, -1)


def make_label(dStart: date, dEnd: date) -> str:
    sA = f"{aMONTHS[dStart.month - 1]} {dStart.year}"
    sB = f"{aMONTHS[dEnd.month - 1]} {dEnd.year}"
    return sA if sA == sB else f"{sA} – {sB}"


def get_global_config(vDb) -> dict:
    vCfg = vDb[sCOL_CONFIGS].find_one({"IUSERID": 0})
    if not vCfg:
        raise PeriodError(500, "Global configuration not found. Run init_db.")
    return vCfg


# =========================
# MEMBUAT PERIODE (otomatis saat dibutuhkan)
# =========================
def _doc(sCode: str, dStart: date, dEnd: date) -> dict:
    return {
        "VPERIODCD": sCode,
        "VLABEL": make_label(dStart, dEnd),
        "DSTART": wib_start(dStart),
        "DEND": wib_start(dEnd),
        "VSTATUS": "OPEN",
        "BMANUALDT": "N", "VDTCHGRSN": None,
        "ICLOSEDBY": None, "DCLOSED": None,
        "VREOPENRSN": None, "IREOPENBY": None, "DREOPENED": None,
        "DLOCKED": None,
    }


def _next_end(dStart: date, nStartDay: int) -> date:
    """Akhir periode = sehari sebelum tanggal mulai alami berikutnya (ISTARTDAY).
    Jika ISTARTDAY baru diubah dan sisa harinya < 15, digabung ke bulan berikutnya."""
    sCode = ym_to_code(dStart.year, dStart.month)
    while True:
        dNextStart = natural_start(sCode, nStartDay)
        if dNextStart > dStart and (dNextStart - dStart).days >= nMIN_AUTO_DAYS:
            return dNextStart - timedelta(days=1)
        sCode = add_months(sCode, 1)


def _prev_start(dEnd: date, nStartDay: int) -> date:
    sCode = ym_to_code(dEnd.year, dEnd.month)
    while True:
        dStart = natural_start(sCode, nStartDay)
        if dStart <= dEnd and (dEnd - dStart).days + 1 >= nMIN_AUTO_DAYS:
            return dStart
        sCode = add_months(sCode, -1)


def _bounds(vPeriod: dict) -> tuple[date, date]:
    return wib_date(vPeriod["DSTART"]), wib_date(vPeriod["DEND"])


def ensure_period(vDb, dDate: date) -> dict:
    """Kembalikan periode yang memuat dDate; buat periode yang belum ada (maju/mundur) tanpa celah."""
    vCol = vDb[sCOL_PERIODS]
    vFound = vCol.find_one({"DSTART": {"$lte": wib_start(dDate)}, "DEND": {"$gte": wib_start(dDate)}})
    if vFound:
        return vFound

    nStartDay = int(get_global_config(vDb)["ISTARTDAY"])
    vFirst = vCol.find_one(sort=[("DSTART", 1)])
    vLast = vCol.find_one(sort=[("DSTART", -1)])

    if not vLast:
        sCode = natural_code_for(dDate, nStartDay)
        dStart = natural_start(sCode, nStartDay)
        vNew = _doc(sCode, dStart, _next_end(dStart, nStartDay))
        vCol.insert_one(vNew)
        return vNew

    if dDate > wib_date(vLast["DEND"]):
        vCur = vLast
        while True:
            dStart = wib_date(vCur["DEND"]) + timedelta(days=1)
            # Kode = bulan tanggal mulai, tetapi selalu setelah kode sebelumnya
            sCode = max(add_months(vCur["VPERIODCD"], 1), natural_code_for(dStart, nStartDay))
            vCur = _doc(sCode, dStart, _next_end(dStart, nStartDay))
            vCol.insert_one(vCur)
            if dDate <= wib_date(vCur["DEND"]):
                return vCur

    # dDate sebelum periode pertama (misalnya ringkasan historis Initial Setup)
    vCur = vFirst
    while True:
        dEnd = wib_date(vCur["DSTART"]) - timedelta(days=1)
        dStart = _prev_start(dEnd, nStartDay)
        sCode = min(add_months(vCur["VPERIODCD"], -1), natural_code_for(dStart, nStartDay))
        vCur = _doc(sCode, dStart, dEnd)
        vCol.insert_one(vCur)
        if dDate >= wib_date(vCur["DSTART"]):
            return vCur


# =========================
# JENDELA KOREKSI & LOCK (PROCMYFFAFINLOCKPRD)
# =========================
def current_period(vDb) -> dict:
    return ensure_period(vDb, today_wib())


def oldest_open_code(vDb) -> str:
    """Kode periode tertua yang masih di dalam jendela koreksi."""
    return add_months(current_period(vDb)["VPERIODCD"], -nWINDOW_BACK)


def lock_old_periods(vDb, iActorId: int | None = None) -> list[str]:
    sOldest = oldest_open_code(vDb)
    aCodes = [v["VPERIODCD"] for v in vDb[sCOL_PERIODS].find(
        {"VPERIODCD": {"$lt": sOldest}, "VSTATUS": {"$ne": "LOCKED"}}, {"VPERIODCD": 1})]
    if not aCodes:
        return []
    # Catatan: snapshot otomatis untuk periode yang masih OPEN dibuat oleh modul Period Closing
    vDb[sCOL_PERIODS].update_many({"VPERIODCD": {"$in": aCodes}},
                                  {"$set": {"VSTATUS": "LOCKED", "DLOCKED": wib_start(today_wib())}})
    write_audit(vDb, iActorId, "PERIOD_LOCKED", "PERIOD", None, {"Periods": aCodes})
    return aCodes


def public_period(vPeriod: dict, sCurrent: str, sOldest: str, dGoLive=None) -> dict:
    dStart, dEnd = _bounds(vPeriod)
    sStatus = vPeriod["VSTATUS"]
    if sStatus != "LOCKED" and vPeriod["VPERIODCD"] < sOldest:
        sStatus = "LOCKED"  # belum diproses job, tapi secara aturan sudah terkunci
    return {
        "Code": vPeriod["VPERIODCD"],
        "Label": vPeriod["VLABEL"],
        "Start": dStart.isoformat(),
        "End": dEnd.isoformat(),
        "Days": (dEnd - dStart).days + 1,
        "Status": sStatus,
        "IsCurrent": vPeriod["VPERIODCD"] == sCurrent,
        "InWindow": vPeriod["VPERIODCD"] >= sOldest,
        "ManualDate": vPeriod.get("BMANUALDT") == "Y",
        "DateChangeReason": vPeriod.get("VDTCHGRSN"),
        "BeforeGoLive": bool(dGoLive and dEnd < dGoLive),
    }


def list_periods(vDb) -> dict:
    vCur = current_period(vDb)
    lock_old_periods(vDb)
    sCurrent = vCur["VPERIODCD"]
    sOldest = add_months(sCurrent, -nWINDOW_BACK)
    vG = get_global_config(vDb)
    dGoLive = wib_date(vG["DGOLIVE"]) if vG.get("DGOLIVE") else None
    sMaxCode = add_months(sCurrent, 1)
    aRows = [public_period(v, sCurrent, sOldest, dGoLive)
             for v in vDb[sCOL_PERIODS].find({"VPERIODCD": {"$lte": sMaxCode}}).sort("DSTART", -1)]
    return {"Current": sCurrent, "OldestEditable": sOldest, "Periods": aRows}


def assert_code_writable(vDb, sCode: str) -> dict:
    """Periode (berdasarkan kode) harus OPEN, di dalam jendela, dan tidak sebelum go-live."""
    vPeriod = vDb[sCOL_PERIODS].find_one({"VPERIODCD": sCode})
    if not vPeriod:
        raise PeriodError(404, f"Period {sCode} not found")
    vCfg = get_global_config(vDb)
    if vCfg.get("DGOLIVE") and vPeriod["DEND"] < vCfg["DGOLIVE"]:
        raise PeriodError(409, f"Period {vPeriod['VLABEL']} is before go-live")
    if sCode < oldest_open_code(vDb) or vPeriod["VSTATUS"] == "LOCKED":
        raise PeriodError(409, "Period is locked")
    if vPeriod["VSTATUS"] == "CLOSED":
        raise PeriodError(409, "Period is closed")
    return vPeriod


def assert_date_writable(vDb, dDate: date) -> str:
    """Dipakai modul transaksi: kembalikan VPERIODCD, atau tolak bila sebelum go-live / periode tidak OPEN."""
    vCfg = get_global_config(vDb)
    if vCfg.get("DGOLIVE") and dDate < wib_date(vCfg["DGOLIVE"]):
        raise PeriodError(409, f"Date is before go-live ({wib_date(vCfg['DGOLIVE']).isoformat()})")
    vPeriod = ensure_period(vDb, dDate)
    if vPeriod["VPERIODCD"] < oldest_open_code(vDb) or vPeriod["VSTATUS"] == "LOCKED":
        raise PeriodError(409, "Period is locked")
    if vPeriod["VSTATUS"] == "CLOSED":
        raise PeriodError(409, "Period is closed")
    return vPeriod["VPERIODCD"]


# =========================
# GESER BATAS PERIODE (PROCMYFFAFINEDITPRD)
# =========================
def shift_boundary(vDb, vActor: dict, sCode: str, dNewEnd: date, sReason: str, fnTxn) -> dict:
    sReason = (sReason or "").strip()
    if len(sReason) < 3:
        raise PeriodError(422, "Reason is required")

    vCol = vDb[sCOL_PERIODS]
    vA = vCol.find_one({"VPERIODCD": sCode})
    if not vA:
        raise PeriodError(404, "Period not found")
    vB = vCol.find_one({"DSTART": {"$gt": vA["DSTART"]}}, sort=[("DSTART", 1)])
    sOldest = oldest_open_code(vDb)

    for vP in filter(None, [vA, vB]):
        if vP["VPERIODCD"] < sOldest or vP["VSTATUS"] == "LOCKED":
            raise PeriodError(409, f"Period {vP['VLABEL']} is locked")
        if vP["VSTATUS"] != "OPEN":
            raise PeriodError(409, f"Period {vP['VLABEL']} is closed. Reopen it first.")

    # Periode sebelum go-live hanya berisi ringkasan historis; batasnya tidak boleh digeser
    # (termasuk batas dengan periode go-live, karena akan menggeser tanggal mulai periode go-live)
    vG = get_global_config(vDb)
    if vG.get("DGOLIVE") and vA["DSTART"] < vG["DGOLIVE"]:
        raise PeriodError(409, f"Period {vA['VLABEL']} is before go-live (history only); its dates cannot be changed")

    dStartA, dOldEnd = _bounds(vA)
    if dNewEnd == dOldEnd:
        raise PeriodError(422, "End date is unchanged")
    nDaysA = (dNewEnd - dStartA).days + 1
    if not nMIN_DAYS <= nDaysA <= nMAX_DAYS:
        raise PeriodError(422, f"Period length must be {nMIN_DAYS}-{nMAX_DAYS} days (now {nDaysA})")
    if vB:
        nDaysB = (wib_date(vB["DEND"]) - dNewEnd).days
        if not nMIN_DAYS <= nDaysB <= nMAX_DAYS:
            raise PeriodError(422, f"Next period length must be {nMIN_DAYS}-{nMAX_DAYS} days (now {nDaysB})")

    # Rentang tanggal yang berpindah periode
    if dNewEnd < dOldEnd:
        dFrom, dTo = dNewEnd + timedelta(days=1), dOldEnd
        sTarget = vB["VPERIODCD"] if vB else add_months(sCode, 1)
    else:
        dFrom, dTo, sTarget = dOldEnd + timedelta(days=1), dNewEnd, sCode
    vRange = {"$gte": wib_start(dFrom), "$lt": wib_end_exclusive(dTo)}
    dNewStartB = dNewEnd + timedelta(days=1)

    def work(vSession):
        aMoved = {}
        vCol.update_one({"VPERIODCD": sCode}, {"$set": {
            "DEND": wib_start(dNewEnd), "VLABEL": make_label(dStartA, dNewEnd),
            "BMANUALDT": "Y", "VDTCHGRSN": sReason}}, session=vSession)
        if vB:
            vCol.update_one({"VPERIODCD": vB["VPERIODCD"]}, {"$set": {
                "DSTART": wib_start(dNewStartB), "VLABEL": make_label(dNewStartB, wib_date(vB["DEND"])),
                "BMANUALDT": "Y", "VDTCHGRSN": sReason}}, session=vSession)
        for sColl, sField, sPrdField in aDATED:
            vRes = vDb[sColl].update_many({sField: vRange}, {"$set": {sPrdField: sTarget}}, session=vSession)
            if vRes.modified_count:
                aMoved[sColl] = vRes.modified_count
        return aMoved

    aMoved = fnTxn(work)
    write_audit(vDb, vActor["IUSERID"], "PERIOD_SHIFTED", "PERIOD", None, {
        "Period": sCode, "OldEnd": dOldEnd.isoformat(), "NewEnd": dNewEnd.isoformat(),
        "Reason": sReason, "MovedTo": sTarget, "Moved": aMoved,
    })
    return {"MovedTo": sTarget, "Moved": aMoved, "From": dFrom.isoformat(), "To": dTo.isoformat()}


# =========================
# UBAH ISTARTDAY: hitung ulang periode berjalan (tanggal akhir) & semua periode setelahnya
# Periode sebelum periode berjalan tidak disentuh.
# =========================
def _first_boundary_end(dStart: date, dMinEnd: date, nStartDay: int) -> date:
    """Tanggal akhir = sehari sebelum tanggal mulai alami (ISTARTDAY baru) yang >= dMinEnd."""
    sCode = ym_to_code(dStart.year, dStart.month)
    while True:
        dEnd = natural_start(sCode, nStartDay) - timedelta(days=1)
        if dEnd >= dMinEnd:
            return dEnd
        sCode = add_months(sCode, 1)


def rebuild_from_current(vDb, nStartDay: int, vSession=None) -> dict:
    """Dipanggil di dalam transaksi setelah ISTARTDAY disimpan."""
    vCol = vDb[sCOL_PERIODS]
    vCur = current_period(vDb)
    if vCur["VSTATUS"] != "OPEN":
        raise PeriodError(409, "Current period is not open")

    dStart = wib_date(vCur["DSTART"])
    dToday = today_wib()
    # Periode masa depan cukup sampai "periode berikutnya", kecuali ada data bertanggal lebih jauh
    # (misalnya jadwal cicilan). Periode lain dibuat otomatis saat dibutuhkan.
    dCoverUntil = dToday
    vGcfg = get_global_config(vDb)
    if vGcfg.get("BSETUPDONE") != "Y" and vGcfg.get("DGOLIVE"):
        # go-live di masa depan (beserta periode sesudahnya) ikut disusun ulang
        dCoverUntil = max(dCoverUntil, wib_date(vGcfg["DGOLIVE"]) + timedelta(days=45))
    for sColl, sField, _ in aDATED:
        vLast = vDb[sColl].find_one({sField: {"$gte": vCur["DSTART"]}}, sort=[(sField, -1)])
        if vLast:
            dCoverUntil = max(dCoverUntil, wib_date(vLast[sField]))
    aOld = {v["VPERIODCD"]: _bounds(v) for v in vCol.find({"DSTART": {"$gte": vCur["DSTART"]}})}

    # Susun ulang: periode berjalan (tanggal mulai tetap) lalu periode berikutnya
    dMinEnd = max(dToday, dStart + timedelta(days=nMIN_AUTO_DAYS - 1))
    aNew = [_doc(vCur["VPERIODCD"], dStart, _first_boundary_end(dStart, dMinEnd, nStartDay))]
    while len(aNew) < 2 or wib_date(aNew[-1]["DEND"]) < dCoverUntil:
        vPrev = aNew[-1]
        dNext = wib_date(vPrev["DEND"]) + timedelta(days=1)
        sCode = max(add_months(vPrev["VPERIODCD"], 1), natural_code_for(dNext, nStartDay))
        aNew.append(_doc(sCode, dNext, _next_end(dNext, nStartDay)))

    vCol.delete_many({"DSTART": {"$gte": vCur["DSTART"]}}, session=vSession)
    vCol.insert_many(aNew, session=vSession)

    # Semua data bertanggal sejak awal periode berjalan dihitung ulang periodenya
    nMoved = 0
    for vP in aNew:
        dA, dB = _bounds(vP)
        vRange = {"$gte": wib_start(dA), "$lt": wib_end_exclusive(dB)}
        for sColl, sField, sPrdField in aDATED:
            vRes = vDb[sColl].update_many({sField: vRange, sPrdField: {"$ne": vP["VPERIODCD"]}},
                                          {"$set": {sPrdField: vP["VPERIODCD"]}}, session=vSession)
            nMoved += vRes.modified_count

    # Go-live (sebelum Finish Setup) ikut pindah ke awal periode dengan kode yang sama;
    # jika kode itu hilang (periode peralihan), ke awal periode pertama setelah tanggal go-live lama
    vG = get_global_config(vDb)
    if vG.get("BSETUPDONE") != "Y" and vG.get("DGOLIVE"):
        dGo = wib_date(vG["DGOLIVE"])
        if dGo >= dStart:
            sGoCode = next((k for k, (a, b) in aOld.items() if a <= dGo <= b), None)
            vMatch = next((v for v in aNew if v["VPERIODCD"] == sGoCode), None) or \
                next((v for v in aNew if wib_date(v["DSTART"]) >= dGo), None)
            if vMatch:
                vDb[sCOL_CONFIGS].update_one({"IUSERID": 0}, {"$set": {"DGOLIVE": vMatch["DSTART"]}},
                                             session=vSession)
                from services.wallet_service import sync_initial_open_dates
                sync_initial_open_dates(vDb, vG["DGOLIVE"], vMatch["DSTART"], vSession)

    return {
        "Old": {k: [a.isoformat(), b.isoformat()] for k, (a, b) in sorted(aOld.items())},
        "New": {v["VPERIODCD"]: [wib_date(v["DSTART"]).isoformat(), wib_date(v["DEND"]).isoformat()] for v in aNew},
        "Moved": nMoved,
    }
