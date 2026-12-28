# =========================
# LAYANAN SETTINGS (BRD 6.7, 6.8, 6.10)
# Konfigurasi global (IUSERID 0) berlaku berdua; konfigurasi per user (IPAYDAY, BNOTIFEML)
# =========================
from datetime import date, timedelta
from decimal import Decimal

from bson.decimal128 import Decimal128

from core.audit import write_audit
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date
from services.period import period_service as prd

sCOL = "MYFFAFIN_MSTCONFIGS"


class SettingsError(Exception):
    def __init__(self, nHttp: int, sMessage: str):
        super().__init__(sMessage)
        self.nHttp = nHttp
        self.sMessage = sMessage


def _dec(vValue) -> Decimal:
    return vValue.to_decimal() if isinstance(vValue, Decimal128) else Decimal(str(vValue or 0))


def _user_config(vDb, iUserId: int) -> dict:
    vCfg = vDb[sCOL].find_one({"IUSERID": iUserId})
    if vCfg:
        return vCfg
    dNow = now_utc()
    vCfg = {"ICONFIGID": next_seq(vDb, "SE_MSTCONFIGS"), "IUSERID": iUserId, "IPAYDAY": 28,
            "BNOTIFEML": "Y", "DCREATED": dNow, "DUPDATED": dNow}
    vDb[sCOL].insert_one(vCfg)
    return vCfg


nGOLIVE_AHEAD = 12  # go-live boleh dipilih s.d. 12 periode setelah periode berjalan (tidak boleh mundur)


def go_live_options(vDb) -> list[dict]:
    """Pilihan tanggal go-live: awal periode berjalan s.d. 12 periode ke depan (tidak ada periode lampau)."""
    aOut = [prd.current_period(vDb)]
    for _ in range(nGOLIVE_AHEAD):
        aOut.append(prd.ensure_period(vDb, wib_date(aOut[-1]["DEND"]) + timedelta(days=1)))
    dToday = today_wib()
    return [{"Code": v["VPERIODCD"], "Label": v["VLABEL"], "Start": wib_date(v["DSTART"]).isoformat(),
             "Started": wib_date(v["DSTART"]) < dToday}
            for v in aOut]


def get_settings_view(vDb, vUser: dict) -> dict:
    vG = prd.get_global_config(vDb)
    vMe = _user_config(vDb, vUser["IUSERID"])
    dGoLive = vG.get("DGOLIVE")
    return {
        "Global": {
            "StartDay": vG["ISTARTDAY"],
            "BufferPct": int((_dec(vG.get("NBUFFERPCT")) * 100).to_integral_value()),
            "Penalty": vG.get("BPENALTY") == "Y",
            "NotifDays": vG.get("ANOTIFDAYS") or [3, 1, 0],
            "AutoCloseDays": vG.get("IAUTOCLOSE") if vG.get("IAUTOCLOSE") in (3, 7) else 3,
            "EFMonths": vG.get("IEFMONTHS") if vG.get("IEFMONTHS") in (3, 6, 9, 12) else 6,
            "GoLive": wib_date(dGoLive).isoformat() if dGoLive else None,
            "SetupDone": vG.get("BSETUPDONE") == "Y",
            # Ringkasan 3 periode sebelum go-live ikut dihitung di rata-rata (Advisor, Smart Savings, dana darurat)
            "UseHistory": vG.get("BUSEHIST", "Y") == "Y",
        },
        "Me": {"PayDay": vMe.get("IPAYDAY"), "NotifEmail": vMe.get("BNOTIFEML", "Y") == "Y"},
        "GoLiveOptions": go_live_options(vDb) if vG.get("BSETUPDONE") != "Y" else [],
    }


def update_global(vDb, vUser: dict, nStartDay: int, nBufferPct: int, bPenalty: bool, aNotifDays: list[int],
                  fnTxn=None, pAutoClose: int = 3, pEFMonths: int = 6, pUseHistory: bool = True) -> None:
    if not 1 <= nStartDay <= 28:
        raise SettingsError(422, "Start day must be 1-28")
    if not 0 <= nBufferPct <= 50:
        raise SettingsError(422, "Buffer must be 0-50%")
    if pEFMonths not in (3, 6, 9, 12):
        raise SettingsError(422, "Emergency fund target must be 3, 6, 9 or 12 months")
    if pAutoClose not in (3, 7):
        raise SettingsError(422, "Auto-close must be 3 or 7 days after the period ends")
    aDays = sorted(set(aNotifDays), reverse=True)
    if not aDays or len(aDays) > 5 or any(not 0 <= n <= 14 for n in aDays):
        raise SettingsError(422, "Choose 1 to 5 reminder days")

    vOld = prd.get_global_config(vDb)
    vNew = {
        "ISTARTDAY": nStartDay,
        "NBUFFERPCT": Decimal128(str(Decimal(nBufferPct) / 100)),
        "BPENALTY": "Y" if bPenalty else "N",
        "ANOTIFDAYS": aDays,
        "IAUTOCLOSE": pAutoClose,  # Period Closing otomatis N hari setelah periode berakhir
        "IEFMONTHS": pEFMonths,    # target dana darurat (bulan pengeluaran wajib)
        "BUSEHIST": "Y" if pUseHistory else "N",  # ringkasan sebelum go-live dipakai di rata-rata
    }
    vDiff = {}
    for sKey, vVal in vNew.items():
        vPrev = vOld.get(sKey)
        if sKey == "NBUFFERPCT":
            if _dec(vPrev) != _dec(vVal):
                vDiff[sKey] = [str(_dec(vPrev)), str(_dec(vVal))]
        elif sKey == "BUSEHIST":
            if (vPrev or "Y") != vVal:
                vDiff[sKey] = [vPrev or "Y", vVal]
        elif vPrev != vVal:
            vDiff[sKey] = [vPrev, vVal]
    if not vDiff:
        return
    vNew["DUPDATED"] = now_utc()

    if "ISTARTDAY" not in vDiff:
        vDb[sCOL].update_one({"IUSERID": 0}, {"$set": vNew})
        write_audit(vDb, vUser["IUSERID"], "SETTINGS_GLOBAL", "CONFIG", 0, vDiff)
        return

    # Tanggal mulai berubah: simpan + susun ulang periode berjalan & setelahnya dalam satu transaksi
    def work(vSession):
        vDb[sCOL].update_one({"IUSERID": 0}, {"$set": vNew}, session=vSession)
        return prd.rebuild_from_current(vDb, nStartDay, vSession)

    vResult = fnTxn(work) if fnTxn else work(None)
    vDiff["Periods"] = vResult
    write_audit(vDb, vUser["IUSERID"], "SETTINGS_GLOBAL", "CONFIG", 0, vDiff)


def update_me(vDb, vUser: dict, nPayDay: int, bNotifEmail: bool | None = None) -> None:
    if not 1 <= nPayDay <= 31:
        raise SettingsError(422, "Payday must be 1-31")
    vOld = _user_config(vDb, vUser["IUSERID"])
    vNew = {"IPAYDAY": nPayDay}
    if bNotifEmail is not None:
        vNew["BNOTIFEML"] = "Y" if bNotifEmail else "N"
    vDiff = {k: [vOld.get(k), v] for k, v in vNew.items() if vOld.get(k) != v}
    if not vDiff:
        return
    vNew["DUPDATED"] = now_utc()
    vDb[sCOL].update_one({"IUSERID": vUser["IUSERID"]}, {"$set": vNew})
    write_audit(vDb, vUser["IUSERID"], "SETTINGS_USER", "CONFIG", vUser["IUSERID"], vDiff)


def set_go_live(vDb, vUser: dict, sPeriodCode: str) -> date:
    vG = prd.get_global_config(vDb)
    if vG.get("BSETUPDONE") == "Y":
        raise SettingsError(409, "Initial Setup is finished; the start date can no longer be changed")
    vOpt = next((v for v in go_live_options(vDb) if v["Code"] == sPeriodCode), None)
    if not vOpt:
        raise SettingsError(422, "The start date must be the start of the current period or one of the next 12 periods")
    vPeriod = vDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": sPeriodCode})
    if vG.get("DGOLIVE") and wib_date(vG["DGOLIVE"]) == wib_date(vPeriod["DSTART"]):
        return wib_date(vPeriod["DSTART"])  # tanggal sama: tidak ada perubahan
    for sColl in ("MYFFAFIN_TXNTRANS", "MYFFAFIN_TXNTRANSFRS", "MYFFAFIN_TXNPAYMENTS"):
        if vDb[sColl].find_one({}, {"_id": 1}):
            raise SettingsError(409, "The start date cannot be changed after transactions have been recorded")
    vPeriod = vDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": sPeriodCode})
    vDb[sCOL].update_one({"IUSERID": 0}, {"$set": {"DGOLIVE": vPeriod["DSTART"], "DUPDATED": now_utc()}})
    from services.wallet.wallet_service import sync_initial_open_dates
    sync_initial_open_dates(vDb, vG.get("DGOLIVE"), vPeriod["DSTART"])
    dGoLive = wib_date(vPeriod["DSTART"])
    write_audit(vDb, vUser["IUSERID"], "GO_LIVE_SET", "CONFIG", 0, {"GoLive": dGoLive.isoformat()})
    return dGoLive
