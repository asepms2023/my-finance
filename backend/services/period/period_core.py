# =========================
# LAYANAN PERIODE (BRD 4.2 & 6.7)
# - Periode bersama berdua, default tanggal 24 -> 23 (ISTARTDAY)
# - VPERIODCD = tahun-bulan tanggal mulai; periode berikutnya selalu +1 bulan
# - Jendela koreksi: periode berjalan (t) + 3 periode sebelumnya; t-4 dst. LOCKED
# - Geser batas & susun ulang periode ada di period_admin.py
# =========================
import calendar
from datetime import date, timedelta

from core.audit import write_audit
from core.reqcache import cached, clear as reqcache_clear
from core.timeutil import today_wib, wib_date, wib_start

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
def code_to_ym(pCode: str) -> tuple[int, int]:
    return int(pCode[:4]), int(pCode[5:7])


def ym_to_code(pYear: int, pMonth: int) -> str:
    return f"{pYear:04d}-{pMonth:02d}"


def add_months(pCode: str, pDelta: int) -> str:
    nYear, nMonth = code_to_ym(pCode)
    nIdx = nYear * 12 + (nMonth - 1) + pDelta
    return ym_to_code(nIdx // 12, nIdx % 12 + 1)


def code_diff(pA: str, pB: str) -> int:
    """Selisih bulan sA - sB."""
    nYa, nMa = code_to_ym(pA)
    nYb, nMb = code_to_ym(pB)
    return (nYa * 12 + nMa) - (nYb * 12 + nMb)


def _day_in_month(pYear: int, pMonth: int, pDay: int) -> date:
    return date(pYear, pMonth, min(pDay, calendar.monthrange(pYear, pMonth)[1]))


def natural_start(pCode: str, pStartDay: int) -> date:
    nYear, nMonth = code_to_ym(pCode)
    return _day_in_month(nYear, nMonth, pStartDay)


def natural_code_for(pDate: date, pStartDay: int) -> str:
    """Kode periode alami (tanpa geser manual) yang memuat tanggal ini."""
    sCode = ym_to_code(pDate.year, pDate.month)
    return sCode if pDate >= natural_start(sCode, pStartDay) else add_months(sCode, -1)


def make_label(pCode: str) -> str:
    """Label periode = satu bulan, yaitu bulan AWAL periode (sama dengan kodenya): 2026-11 -> "Nov 2026"
    untuk 24 Nov 2026 - 23 Des 2026. Tanggal lengkap ditampilkan terpisah (hover)."""
    iYear, iMonth = int(pCode[:4]), int(pCode[5:7])
    return f"{aMONTHS[iMonth - 1]} {iYear}"


_bLabelsChecked = False


def normalize_labels(pDb) -> int:
    """Periode lama berlabel dua bulan ("Nov 2026 – Dec 2026") diubah ke label satu bulan. Aman diulang."""
    nFixed = 0
    for v in pDb[sCOL_PERIODS].find({}, {"VPERIODCD": 1, "VLABEL": 1}):
        sWant = make_label(v["VPERIODCD"])
        if v.get("VLABEL") != sWant:
            pDb[sCOL_PERIODS].update_one({"VPERIODCD": v["VPERIODCD"]}, {"$set": {"VLABEL": sWant}})
            nFixed += 1
    return nFixed


def get_global_config(pDb) -> dict:
    vCfg = cached("cfg", lambda: pDb[sCOL_CONFIGS].find_one({"IUSERID": 0}))
    if not vCfg:
        raise PeriodError(500, "Global configuration not found. Run init_db.")
    return vCfg


# =========================
# MEMBUAT PERIODE (otomatis saat dibutuhkan)
# =========================
def _doc(pCode: str, pStart: date, pEnd: date) -> dict:
    return {
        "VPERIODCD": pCode,
        "VLABEL": make_label(pCode),
        "DSTART": wib_start(pStart),
        "DEND": wib_start(pEnd),
        "VSTATUS": "OPEN",
        "BMANUALDT": "N", "VDTCHGRSN": None,
        "ICLOSEDBY": None, "DCLOSED": None,
        "VREOPENRSN": None, "IREOPENBY": None, "DREOPENED": None,
        "DLOCKED": None,
    }


def _next_end(pStart: date, pStartDay: int) -> date:
    """Akhir periode = sehari sebelum tanggal mulai alami berikutnya (ISTARTDAY).
    Jika ISTARTDAY baru diubah dan sisa harinya < 15, digabung ke bulan berikutnya."""
    sCode = ym_to_code(pStart.year, pStart.month)
    while True:
        dNextStart = natural_start(sCode, pStartDay)
        if dNextStart > pStart and (dNextStart - pStart).days >= nMIN_AUTO_DAYS:
            return dNextStart - timedelta(days=1)
        sCode = add_months(sCode, 1)


def _prev_start(pEnd: date, pStartDay: int) -> date:
    sCode = ym_to_code(pEnd.year, pEnd.month)
    while True:
        dStart = natural_start(sCode, pStartDay)
        if dStart <= pEnd and (pEnd - dStart).days + 1 >= nMIN_AUTO_DAYS:
            return dStart
        sCode = add_months(sCode, -1)


def _bounds(pPeriod: dict) -> tuple[date, date]:
    return wib_date(pPeriod["DSTART"]), wib_date(pPeriod["DEND"])


def _all_periods(pDb) -> list[dict] | None:
    """Semua periode (koleksi kecil) dibaca SEKALI per request GET; di luar GET → None (selalu baca DB)."""
    from core.reqcache import active
    if not active():
        return None
    return cached("prd-all", lambda: list(pDb[sCOL_PERIODS].find()))


def period_by_code(pDb, pCode: str) -> dict | None:
    """Dokumen periode berdasarkan kode; memakai daftar periode yang sudah dibaca bila ada."""
    aAll = _all_periods(pDb)
    if aAll is not None:
        vHit = next((v for v in aAll if v["VPERIODCD"] == pCode), None)
        if vHit:
            return vHit
    return pDb[sCOL_PERIODS].find_one({"VPERIODCD": pCode})


def ensure_period(pDb, pDate: date) -> dict:
    """Kembalikan periode yang memuat dDate; buat periode yang belum ada (maju/mundur) tanpa celah."""
    vCol = pDb[sCOL_PERIODS]
    aAll = _all_periods(pDb)
    if aAll:
        vHit = next((v for v in aAll if _bounds(v)[0] <= pDate <= _bounds(v)[1]), None)
        if vHit:
            return vHit
    vFound = cached(("prd", pDate), lambda: vCol.find_one({"DSTART": {"$lte": wib_start(pDate)},
                                                            "DEND": {"$gte": wib_start(pDate)}}))
    if vFound:
        return vFound

    nStartDay = int(get_global_config(pDb)["ISTARTDAY"])
    vFirst = vCol.find_one(sort=[("DSTART", 1)])
    vLast = vCol.find_one(sort=[("DSTART", -1)])

    if not vLast:
        sCode = natural_code_for(pDate, nStartDay)
        dStart = natural_start(sCode, nStartDay)
        vNew = _doc(sCode, dStart, _next_end(dStart, nStartDay))
        vCol.insert_one(vNew)
        reqcache_clear()
        return vNew

    if pDate > wib_date(vLast["DEND"]):
        vCur = vLast
        while True:
            dStart = wib_date(vCur["DEND"]) + timedelta(days=1)
            # Kode = bulan tanggal mulai, tetapi selalu setelah kode sebelumnya
            sCode = max(add_months(vCur["VPERIODCD"], 1), natural_code_for(dStart, nStartDay))
            vCur = _doc(sCode, dStart, _next_end(dStart, nStartDay))
            vCol.insert_one(vCur)
            reqcache_clear()
            if pDate <= wib_date(vCur["DEND"]):
                return vCur

    # dDate sebelum periode pertama (misalnya ringkasan historis Initial Setup)
    vCur = vFirst
    while True:
        dEnd = wib_date(vCur["DSTART"]) - timedelta(days=1)
        dStart = _prev_start(dEnd, nStartDay)
        sCode = min(add_months(vCur["VPERIODCD"], -1), natural_code_for(dStart, nStartDay))
        vCur = _doc(sCode, dStart, dEnd)
        vCol.insert_one(vCur)
        reqcache_clear()
        if pDate >= wib_date(vCur["DSTART"]):
            return vCur


# =========================
# JENDELA KOREKSI & LOCK (PROCMYFFAFINLOCKPRD)
# =========================
def current_period(pDb) -> dict:
    global _bLabelsChecked
    if not _bLabelsChecked:  # sekali per proses: label lama otomatis diperbarui setelah deploy
        _bLabelsChecked = True
        if normalize_labels(pDb):
            reqcache_clear()
    return ensure_period(pDb, today_wib())


def oldest_open_code(pDb) -> str:
    """Kode periode tertua yang masih di dalam jendela koreksi."""
    return add_months(current_period(pDb)["VPERIODCD"], -nWINDOW_BACK)


def lock_old_periods(pDb, pActorId: int | None = None) -> list[str]:
    sOldest = oldest_open_code(pDb)
    aCodes = [v["VPERIODCD"] for v in pDb[sCOL_PERIODS].find(
        {"VPERIODCD": {"$lt": sOldest}, "VSTATUS": {"$ne": "LOCKED"}}, {"VPERIODCD": 1})]
    if not aCodes:
        return []
    # Snapshot periode yang tidak pernah di-Close dibuat closing_service.auto_close_old (job harian & halaman Closing)
    pDb[sCOL_PERIODS].update_many({"VPERIODCD": {"$in": aCodes}},
                                  {"$set": {"VSTATUS": "LOCKED", "DLOCKED": wib_start(today_wib())}})
    write_audit(pDb, pActorId, "PERIOD_LOCKED", "PERIOD", None, {"Periods": aCodes})
    reqcache_clear()
    return aCodes


def public_period(pPeriod: dict, pCurrent: str, pOldest: str, pGoLive=None) -> dict:
    dStart, dEnd = _bounds(pPeriod)
    sStatus = pPeriod["VSTATUS"]
    if sStatus != "LOCKED" and pPeriod["VPERIODCD"] < pOldest:
        sStatus = "LOCKED"  # belum diproses job, tapi secara aturan sudah terkunci
    return {
        "Code": pPeriod["VPERIODCD"],
        "Label": pPeriod["VLABEL"],
        "Start": dStart.isoformat(),
        "End": dEnd.isoformat(),
        "Days": (dEnd - dStart).days + 1,
        "Status": sStatus,
        "IsCurrent": pPeriod["VPERIODCD"] == pCurrent,
        "InWindow": pPeriod["VPERIODCD"] >= pOldest,
        "ManualDate": pPeriod.get("BMANUALDT") == "Y",
        "DateChangeReason": pPeriod.get("VDTCHGRSN"),
        "BeforeGoLive": bool(pGoLive and dEnd < pGoLive),
    }


def list_periods(pDb) -> dict:
    vCur = current_period(pDb)
    lock_old_periods(pDb)
    sCurrent = vCur["VPERIODCD"]
    sOldest = add_months(sCurrent, -nWINDOW_BACK)
    vG = get_global_config(pDb)
    dGoLive = wib_date(vG["DGOLIVE"]) if vG.get("DGOLIVE") else None
    sMaxCode = add_months(sCurrent, 1)
    aRows = [public_period(v, sCurrent, sOldest, dGoLive)
             for v in pDb[sCOL_PERIODS].find({"VPERIODCD": {"$lte": sMaxCode}}).sort("DSTART", -1)]
    return {"Current": sCurrent, "OldestEditable": sOldest, "Periods": aRows}


def assert_code_writable(pDb, pCode: str) -> dict:
    """Periode (berdasarkan kode) harus OPEN, di dalam jendela, dan tidak sebelum go-live."""
    vPeriod = pDb[sCOL_PERIODS].find_one({"VPERIODCD": pCode})
    if not vPeriod:
        raise PeriodError(404, f"Period {pCode} not found")
    vCfg = get_global_config(pDb)
    if vCfg.get("DGOLIVE") and vPeriod["DEND"] < vCfg["DGOLIVE"]:
        raise PeriodError(409, f"Period {vPeriod['VLABEL']} is before the start date")
    if pCode < oldest_open_code(pDb) or vPeriod["VSTATUS"] == "LOCKED":
        raise PeriodError(409, "Period is locked")
    if vPeriod["VSTATUS"] == "CLOSED":
        raise PeriodError(409, "Period is closed")
    return vPeriod


def assert_date_writable(pDb, pDate: date) -> str:
    """Dipakai modul transaksi: kembalikan VPERIODCD, atau tolak bila sebelum go-live / periode tidak OPEN."""
    vCfg = get_global_config(pDb)
    if vCfg.get("DGOLIVE") and pDate < wib_date(vCfg["DGOLIVE"]):
        raise PeriodError(409, f"Date is before the start date ({wib_date(vCfg['DGOLIVE']).isoformat()})")
    vPeriod = ensure_period(pDb, pDate)
    if vPeriod["VPERIODCD"] < oldest_open_code(pDb) or vPeriod["VSTATUS"] == "LOCKED":
        raise PeriodError(409, "Period is locked")
    if vPeriod["VSTATUS"] == "CLOSED":
        raise PeriodError(409, "Period is closed")
    return vPeriod["VPERIODCD"]
