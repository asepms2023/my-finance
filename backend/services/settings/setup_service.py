# =========================
# INITIAL SETUP (BRD 6.10)
# Langkah 1 go-live (settings_service), 2 dompet (wallet_service),
# 3 ringkasan 3 periode sebelum go-live -> MYFFAFIN_HISSNAPS (BHISTORIC = "Y")
# Langkah 4-6 (cicilan berjalan, goal, Finish Setup) dibuat bersama modul Installments & Savings.
# =========================
from datetime import timedelta

from core.audit import write_audit
from core.money import MoneyError, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date
from services.period import period_service as prd

sCOL_SNAPS = "MYFFAFIN_HISSNAPS"
nHIST_PERIODS = 3


class SetupError(Exception):
    def __init__(self, nHttp: int, sMessage: str):
        super().__init__(sMessage)
        self.nHttp = nHttp
        self.sMessage = sMessage


def history_periods(vDb) -> list[dict]:
    """3 periode tepat sebelum periode go-live (dibuat bila belum ada), urut lama -> baru."""
    vG = prd.get_global_config(vDb)
    if not vG.get("DGOLIVE"):
        return []
    aOut = []
    dCursor = wib_date(vG["DGOLIVE"])
    for _ in range(nHIST_PERIODS):
        vP = prd.ensure_period(vDb, dCursor - timedelta(days=1))
        aOut.insert(0, vP)
        dCursor = wib_date(vP["DSTART"])
    return aOut


def _editable(vDb, vPeriod: dict, bSetupDone: bool) -> bool:
    # Sebelum Finish Setup bebas; setelahnya hanya selama di dalam jendela 3 periode
    return not bSetupDone or vPeriod["VPERIODCD"] >= prd.oldest_open_code(vDb)


def _row(vSnap: dict | None) -> dict | None:
    if not vSnap:
        return None
    return {"Income": out(vSnap.get("MINCOME")), "RoutineExpense": out(vSnap.get("MROUTEXP")),
            "PartnerNet": out(vSnap.get("MPARTNERNET"))}


def get_setup(vDb, vUser: dict) -> dict:
    vG = prd.get_global_config(vDb)
    bDone = vG.get("BSETUPDONE") == "Y"
    aPeriods = history_periods(vDb)
    aCodes = [v["VPERIODCD"] for v in aPeriods]
    vPartner = vDb["MYFFAFIN_MSTUSERS"].find_one({"BACTIVE": "Y", "IUSERID": {"$ne": vUser["IUSERID"]}})

    def snaps(iUserId):
        return {v["VPERIODCD"]: v for v in vDb[sCOL_SNAPS].find(
            {"IUSERID": iUserId, "BHISTORIC": "Y", "VPERIODCD": {"$in": aCodes}})}

    vMine = snaps(vUser["IUSERID"])
    vTheirs = snaps(vPartner["IUSERID"]) if vPartner else {}
    nMyWallets = vDb["MYFFAFIN_MSTWALLETS"].count_documents({"IUSERID": vUser["IUSERID"], "VSTATUS": "ACTIVE"})
    nPartnerWallets = vDb["MYFFAFIN_MSTWALLETS"].count_documents(
        {"IUSERID": vPartner["IUSERID"], "VSTATUS": "ACTIVE"}) if vPartner else 0

    nMyInstalls = vDb["MYFFAFIN_MSTINSTALLS"].count_documents({"IUSERID": vUser["IUSERID"],
                                                              "VSTATUS": {"$ne": "CANCELLED"}})
    nGoals = vDb["MYFFAFIN_MSTGOALS"].count_documents({"VSTATUS": {"$ne": "CANCELLED"}, "$or": [
        {"VSCOPE": "JOINT"}, {"IOWNERID": vUser["IUSERID"]}]})
    return {
        "GoLive": wib_date(vG["DGOLIVE"]).isoformat() if vG.get("DGOLIVE") else None,
        "SetupDone": bDone,
        "Installments": {"Mine": nMyInstalls},
        "Goals": {"Mine": nGoals},
        "FinishBlockers": finish_blockers(vDb),
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "Wallets": {"Mine": nMyWallets, "Partner": nPartnerWallets},
        "History": [{
            "Code": v["VPERIODCD"], "Label": v["VLABEL"],
            "Start": wib_date(v["DSTART"]).isoformat(), "End": wib_date(v["DEND"]).isoformat(),
            "Editable": _editable(vDb, v, bDone),
            "Mine": _row(vMine.get(v["VPERIODCD"])),
            "PartnerFilled": v["VPERIODCD"] in vTheirs,
        } for v in aPeriods],
    }


def save_history(vDb, vUser: dict, aRows: list[dict]) -> None:
    vG = prd.get_global_config(vDb)
    if not vG.get("DGOLIVE"):
        raise SetupError(409, "Set the start date first")
    bDone = vG.get("BSETUPDONE") == "Y"
    vPeriods = {v["VPERIODCD"]: v for v in history_periods(vDb)}

    aClean = []
    for vRow in aRows:
        sCode = vRow.get("periodCode")
        vP = vPeriods.get(sCode)
        if not vP:
            raise SetupError(422, f"Period {sCode} is not one of the 3 periods before the start date")
        if not _editable(vDb, vP, bDone):
            raise SetupError(409, f"Period {vP['VLABEL']} is locked")
        if all(vRow.get(k) in (None, "") for k in ("income", "routineExpense", "partnerNet")):
            aClean.append((sCode, None, None, None))  # dikosongkan -> hapus ringkasan periode ini
            continue
        try:
            dIncome = parse_amount(vRow.get("income") or 0, f"{vP['VLABEL']} income")
            dRoutine = parse_amount(vRow.get("routineExpense") or 0, f"{vP['VLABEL']} routine expense")
            dPartner = parse_amount(vRow.get("partnerNet") or 0, f"{vP['VLABEL']} partner transfer", True)
        except MoneyError as vErr:
            raise SetupError(422, str(vErr)) from None
        aClean.append((sCode, dIncome, dRoutine, dPartner))

    dNow = now_utc()
    vCol = vDb[sCOL_SNAPS]
    vAudit = {}
    for sCode, dIncome, dRoutine, dPartner in aClean:
        if dIncome is None:
            vCol.delete_one({"VPERIODCD": sCode, "IUSERID": vUser["IUSERID"], "BHISTORIC": "Y"})
            vAudit[sCode] = "cleared"
            continue
        vSet = {"MINCOME": to_d128(dIncome), "MROUTEXP": to_d128(dRoutine), "MPARTNERNET": to_d128(dPartner),
                "BHISTORIC": "Y", "DSNAPPED": dNow}
        vOld = vCol.find_one({"VPERIODCD": sCode, "IUSERID": vUser["IUSERID"]})
        if vOld:
            if vOld.get("BHISTORIC") != "Y":
                raise SetupError(409, f"Period {sCode} already has a real closing snapshot")
            vCol.update_one({"ISNAPID": vOld["ISNAPID"]}, {"$set": vSet})
        else:
            vCol.insert_one(dict(vSet, ISNAPID=next_seq(vDb, "SE_HISSNAPS"), VPERIODCD=sCode,
                                 IUSERID=vUser["IUSERID"]))
        vAudit[sCode] = {"Income": str(dIncome), "Routine": str(dRoutine), "PartnerNet": str(dPartner)}

    # Ringkasan historis untuk periode yang bukan lagi "3 sebelum go-live" (go-live diganti) dibuang
    if not bDone:
        vCol.delete_many({"IUSERID": vUser["IUSERID"], "BHISTORIC": "Y",
                          "VPERIODCD": {"$nin": list(vPeriods.keys())}})

    # Catatan: transaksi harian bertanggal sebelum go-live sudah ditolak oleh assert_date_writable
    write_audit(vDb, vUser["IUSERID"], "SETUP_HISTORY", "SNAPSHOT", None, vAudit)
    return None


def history_values(vDb, iUserId: int, sCode: str) -> dict | None:
    """Dipakai Advisor/Analyzer nanti: angka historis per user per periode."""
    vSnap = vDb[sCOL_SNAPS].find_one({"IUSERID": iUserId, "VPERIODCD": sCode})
    if not vSnap:
        return None
    return {"Income": to_dec(vSnap.get("MINCOME")), "RoutineExpense": to_dec(vSnap.get("MROUTEXP")),
            "PartnerNet": to_dec(vSnap.get("MPARTNERNET"))}


# =========================
# LANGKAH 6 - FINISH SETUP
# =========================
def finish_blockers(pDb) -> list[str]:
    vG = prd.get_global_config(pDb)
    aOut = []
    if not vG.get("DGOLIVE"):
        aOut.append("Start date is not set")
    for vU in pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}):
        if not pDb["MYFFAFIN_MSTWALLETS"].find_one({"IUSERID": vU["IUSERID"], "VSTATUS": "ACTIVE"}):
            aOut.append(f"{vU.get('VDISPNAME') or vU['VUSERNAME']} has no wallet yet")
    return aOut


def finish_setup(pDb, pUser: dict) -> None:
    vG = prd.get_global_config(pDb)
    if vG.get("BSETUPDONE") == "Y":
        raise SetupError(409, "Initial Setup is already finished")
    aBlock = finish_blockers(pDb)
    if aBlock:
        raise SetupError(409, "Cannot finish yet: " + "; ".join(aBlock))
    pDb["MYFFAFIN_MSTCONFIGS"].update_one({"IUSERID": 0}, {"$set": {"BSETUPDONE": "Y", "DSETUPDT": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "SETUP_FINISHED", "CONFIG", 0, {
        "GoLive": wib_date(vG["DGOLIVE"]).isoformat(),
        "Wallets": pDb["MYFFAFIN_MSTWALLETS"].count_documents({"VSTATUS": "ACTIVE"}),
        "Installments": pDb["MYFFAFIN_MSTINSTALLS"].count_documents({"VSTATUS": {"$ne": "CANCELLED"}}),
        "Goals": pDb["MYFFAFIN_MSTGOALS"].count_documents({"VSTATUS": {"$ne": "CANCELLED"}}),
        "HistorySummaries": pDb[sCOL_SNAPS].count_documents({"BHISTORIC": "Y"}),
    })
