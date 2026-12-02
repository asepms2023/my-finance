# =========================
# PERIOD CLOSING OTOMATIS (masa tenggang)
# - Periode yang sudah berakhir dan masih OPEN ditutup otomatis oleh job harian setelah IAUTOCLOSE hari
#   (Settings: 3 atau 7). Contoh periode berakhir 23 Des, tenggang 3 hari -> ditutup 27 Des pagi.
#   Selama 24-26 Des transaksi yang terlambat masih bisa dicatat.
# - Ditutup sama seperti Close manual (snapshot, item menggantung di-SKIP), ditandai BAUTOCLOSE = "Y".
#   Saldo dianggap belum dicek; Overview menampilkan banner sampai di-Reopen atau ditandai "OK" (BAUTOACK).
# - Ditutup berurutan; berhenti bila ada periode yang belum boleh ditutup.
# =========================
from datetime import date, timedelta

from core.audit import write_audit
from core.timeutil import today_wib, wib_date
from services.budget.plan_metrics import go_live_code
from services.closing import closing_service as cs
from services.period import period_service as prd
from services.transaction.txn_common import TxnError

aGRACE_DAYS = (3, 7)
nDEFAULT_GRACE = 3


def grace_days(pDb) -> int:
    nDays = prd.get_global_config(pDb).get("IAUTOCLOSE")
    return nDays if nDays in aGRACE_DAYS else nDEFAULT_GRACE


def auto_close_on(pPeriod: dict, pGrace: int) -> date:
    """Tanggal periode ini ditutup otomatis (job pagi hari itu)."""
    return wib_date(pPeriod["DEND"]) + timedelta(days=pGrace + 1)


def pending_periods(pDb) -> list[dict]:
    """Periode sejak go-live yang sudah berakhir tetapi masih OPEN (urut dari yang tertua)."""
    sGo = go_live_code(pDb)
    if not sGo:
        return []
    sOldest = prd.oldest_open_code(pDb)
    dToday = today_wib()
    return [v for v in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$gte": max(sGo, sOldest)}, "VSTATUS": "OPEN"})
            .sort("VPERIODCD", 1) if wib_date(v["DEND"]) < dToday]


def auto_close_due(pDb, pTxn) -> list[str]:
    nGrace = grace_days(pDb)
    sGo = go_live_code(pDb)
    sOldest = prd.oldest_open_code(pDb)
    aDone = []
    for vP in pending_periods(pDb):
        if today_wib() < auto_close_on(vP, nGrace):
            break
        if cs.close_block(pDb, pDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": vP["VPERIODCD"]}), sGo, sOldest):
            break
        try:
            cs.close(pDb, None, vP["VPERIODCD"], pTxn, pAuto=True)
        except TxnError:
            break
        aDone.append(vP["VPERIODCD"])
    return aDone


def acknowledge(pDb, pUser: dict, pCode: str) -> None:
    """Tombol "Numbers are fine" pada banner auto-close."""
    vP = pDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": pCode})
    if not vP or vP.get("BAUTOCLOSE") != "Y":
        raise TxnError(404, "This period was not closed automatically")
    pDb[prd.sCOL_PERIODS].update_one({"VPERIODCD": pCode}, {"$set": {"BAUTOACK": "Y"}})
    write_audit(pDb, pUser["IUSERID"], "PERIOD_AUTOCLOSE_OK", "PERIOD", None, {"Period": pCode})


def banners(pDb) -> dict:
    """Untuk Overview: periode yang menunggu Close, dan periode yang ditutup otomatis tetapi belum dicek."""
    nGrace = grace_days(pDb)
    aPending = [{"Code": v["VPERIODCD"], "Label": v["VLABEL"], "AutoCloseOn": auto_close_on(v, nGrace).isoformat()}
                for v in pending_periods(pDb)]
    sOldest = prd.oldest_open_code(pDb)
    aAuto = [{"Code": v["VPERIODCD"], "Label": v["VLABEL"]} for v in pDb[prd.sCOL_PERIODS].find(
        {"VPERIODCD": {"$gte": sOldest}, "VSTATUS": "CLOSED", "BAUTOCLOSE": "Y", "BAUTOACK": {"$ne": "Y"}})
        .sort("VPERIODCD", 1)]
    return {"ToClose": aPending, "AutoClosed": aAuto, "GraceDays": nGrace}
