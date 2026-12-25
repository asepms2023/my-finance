# =========================
# ATURAN BERSAMA TRANSAKSI & TRANSFER
# =========================
from datetime import date

from core.reqcache import cached
from core.timeutil import today_wib, wib_date
from services.period import period_service as prd


class TxnError(Exception):
    def __init__(self, nHttp: int, sMessage: str):
        super().__init__(sMessage)
        self.nHttp = nHttp
        self.sMessage = sMessage


def parse_date(sValue) -> date:
    try:
        return date.fromisoformat(str(sValue))
    except ValueError:
        raise TxnError(422, "Date is invalid") from None


def check_date(vDb, dDate: date, aWallets: list[dict]) -> str:
    """Tanggal tidak di masa depan, tidak sebelum tanggal buka dompet, periode harus OPEN.
    Mengembalikan VPERIODCD."""
    if dDate > today_wib():
        raise TxnError(422, "Date cannot be in the future")
    for vW in aWallets:
        if dDate < wib_date(vW["DOPENDATE"]):
            raise TxnError(422, f"Date is before {vW['VWALLETNM']} was opened ({wib_date(vW['DOPENDATE'])})")
    try:
        return prd.assert_date_writable(vDb, dDate)
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None


def clean_note(sNote) -> str | None:
    sNote = " ".join(str(sNote or "").split())
    if len(sNote) > 200:
        raise TxnError(422, "Note is too long (max 200 characters)")
    return sNote or None


def clean_reason(sReason) -> str:
    sReason = " ".join(str(sReason or "").split())
    if len(sReason) < 3:
        raise TxnError(422, "Reason is required")
    if len(sReason) > 200:
        raise TxnError(422, "Reason is too long (max 200 characters)")
    return sReason


def partner_of(vDb, vUser: dict) -> dict | None:
    return cached(("partner", vUser["IUSERID"]),
                  lambda: vDb["MYFFAFIN_MSTUSERS"].find_one({"BACTIVE": "Y", "IUSERID": {"$ne": vUser["IUSERID"]}}))


def _range(pP: dict) -> dict:
    """Tanggal awal & akhir periode (untuk hover label satu bulan)."""
    return {"Start": wib_date(pP["DSTART"]).isoformat(), "End": wib_date(pP["DEND"]).isoformat()}


def period_options(vDb) -> list[dict]:
    """Periode yang bisa dipilih di filter: dari go-live (atau periode tertua) s.d. periode berjalan."""
    vCur = prd.current_period(vDb)
    vG = prd.get_global_config(vDb)
    vFilter = {"DSTART": {"$lte": vCur["DSTART"]}}
    if vG.get("DGOLIVE"):
        vFilter["DEND"] = {"$gte": vG["DGOLIVE"]}
    aOut = [{"Code": v["VPERIODCD"], "Label": v["VLABEL"], "IsCurrent": v["VPERIODCD"] == vCur["VPERIODCD"],
             "Status": v["VSTATUS"], **_range(v)}
            for v in vDb[prd.sCOL_PERIODS].find(vFilter).sort("DSTART", -1)]
    # Periode berikutnya juga ditampilkan (hanya lihat), karena tagihan cicilan yang dikonfirmasi/dibayar
    # lebih awal tercatat di periode jatuh temponya
    vNext = prd.period_by_code(vDb, prd.add_months(vCur["VPERIODCD"], 1))
    if aOut and vNext and (not vG.get("DGOLIVE") or vNext["DEND"] >= vG["DGOLIVE"]):
        aOut.insert(0, {"Code": vNext["VPERIODCD"], "Label": vNext["VLABEL"], "IsCurrent": False,
                        "Status": vNext["VSTATUS"], "IsFuture": True, **_range(vNext)})
    if not aOut and vG.get("DGOLIVE"):
        # Go-live masih di masa depan: tampilkan periode go-live saja (belum bisa diisi)
        vGo = prd.ensure_period(vDb, wib_date(vG["DGOLIVE"]))
        aOut = [{"Code": vGo["VPERIODCD"], "Label": vGo["VLABEL"], "IsCurrent": False, "Status": vGo["VSTATUS"],
                 **_range(vGo)}]
    return aOut


def recording_starts(vDb) -> str | None:
    """Tanggal go-live bila masih di masa depan (pencatatan belum bisa dimulai)."""
    vG = prd.get_global_config(vDb)
    if vG.get("DGOLIVE") and wib_date(vG["DGOLIVE"]) > today_wib():
        return wib_date(vG["DGOLIVE"]).isoformat()
    return None
