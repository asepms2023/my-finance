# =========================
# ANGKA PER PERIODE (Bab 4.2) - dipakai Budgets, Savings Analyzer, PayLater Advisor, Overview
# - Income         : Σ INCOME (ACTIVE)
# - Partner Net    : Σ transfer PARTNER diterima − Σ dikirim (SETTLE tidak dihitung)
# - Routine Expense: Σ EXPENSE dengan VSOURCE MANUAL/TRFFEE/RECUR/SPLIT (termasuk dari kartu kredit)
#                    Tidak termasuk cicilan, ADVANCE, dan belanja dari tabungan (GOALSPEND)
# - Debt Expense   : Σ EXPENSE INSTALLMENT / INSTALLPAY
# - From Savings   : Σ EXPENSE GOALSPEND (dibelanjakan langsung dari tabungan; tidak memotong Expense Cap)
# - Saved          : Σ setoran − Σ penarikan goal oleh user di periode itu (tanpa saldo historis)
# =========================
from decimal import Decimal

from core.money import dZERO, to_dec
from core.reqcache import cached
from core.timeutil import wib_date
from services.period import period_service as prd

sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_F = "MYFFAFIN_TXNTRANSFRS"
sCOL_X = "MYFFAFIN_TXNGOALTRXS"
sCOL_SNAPS = "MYFFAFIN_HISSNAPS"
aROUTINE = ("MANUAL", "TRFFEE", "RECUR", "SPLIT")
aDEBT = ("INSTALLMENT", "INSTALLPAY")
nAVG_PERIODS = 3


def period_metrics(pDb, pUserId: int, pCode: str) -> dict:
    # Satu halaman bisa meminta periode yang sama dua kali (Expense Cap periode lalu & Analyzer)
    return dict(cached(("pm", pUserId, pCode), lambda: _period_metrics(pDb, pUserId, pCode)))


def _period_metrics(pDb, pUserId: int, pCode: str) -> dict:
    # Saved = setoran − penarikan (bersih); Deposited = setoran saja (dibandingkan dengan target tabungan);
    # UsedPlanned = dipakai dari tabungan untuk belanja (mode SPENT), mis. sinking fund service motor
    vM = {k: dZERO for k in ("Income", "PartnerNet", "RoutineExpense", "DebtExpense", "FromSavings", "Saved",
                             "Deposited", "UsedPlanned")}
    for v in pDb[sCOL_T].find({"IUSERID": pUserId, "VPERIODCD": pCode, "VSTATUS": "ACTIVE"},
                              {"VTRANSTYPE": 1, "VSOURCE": 1, "MAMOUNT": 1}):
        dAmt = to_dec(v["MAMOUNT"])
        if v["VTRANSTYPE"] == "INCOME":
            vM["Income"] += dAmt
        elif v["VTRANSTYPE"] == "EXPENSE":
            sSrc = v.get("VSOURCE")
            if sSrc in aROUTINE:
                vM["RoutineExpense"] += dAmt
            elif sSrc in aDEBT:
                vM["DebtExpense"] += dAmt
            elif sSrc == "GOALSPEND":
                vM["FromSavings"] += dAmt
    for v in pDb[sCOL_F].find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE", "VTRFTYPE": "PARTNER",
                               "$or": [{"IUSERID": pUserId}, {"ITOUSERID": pUserId}]}):
        dAmt = to_dec(v["MAMOUNT"])
        if v.get("ITOUSERID") == pUserId:
            vM["PartnerNet"] += dAmt
        if v["IUSERID"] == pUserId:
            vM["PartnerNet"] -= dAmt
    for v in pDb[sCOL_X].find({"IUSERID": pUserId, "VPERIODCD": pCode, "VSTATUS": "ACTIVE",
                               "BHISTORIC": {"$ne": "Y"}}):
        dAmt = to_dec(v["MAMOUNT"])
        vM["Saved"] += dAmt * (1 if v["VDIRECTION"] == "IN" else -1)
        if v["VDIRECTION"] == "IN":
            vM["Deposited"] += dAmt
        elif v.get("VOUTMODE") == "SPENT":
            vM["UsedPlanned"] += dAmt
    return vM


def routine_by_category(pDb, pUserId: int, pCode: str) -> dict:
    vOut = {}
    for v in pDb[sCOL_T].find({"IUSERID": pUserId, "VPERIODCD": pCode, "VSTATUS": "ACTIVE",
                               "VTRANSTYPE": "EXPENSE", "VSOURCE": {"$in": list(aROUTINE)}}):
        vOut[v.get("ICATID")] = vOut.get(v.get("ICATID"), dZERO) + to_dec(v["MAMOUNT"])
    return vOut


def _snapshots(pDb, pUserId: int) -> dict:
    """Semua snapshot user (closing & historis) dibaca sekali per request."""
    return cached(("snaps", pUserId), lambda: {v["VPERIODCD"]: v for v in pDb[sCOL_SNAPS].find({"IUSERID": pUserId})})


def _base_values(pDb, pUserId: int, pCode: str, pGoLiveCode: str | None) -> dict | None:
    """Income / Partner Net / Routine satu periode lampau: snapshot (closing atau historis) atau hitung langsung."""
    vSnap = _snapshots(pDb, pUserId).get(pCode)
    if vSnap and vSnap.get("MINCOME") is not None:
        return {"Income": to_dec(vSnap.get("MINCOME")), "PartnerNet": to_dec(vSnap.get("MPARTNERNET")),
                "RoutineExpense": to_dec(vSnap.get("MROUTEXP")), "Source": "history" if vSnap.get("BHISTORIC") == "Y"
                else "closed"}
    if pGoLiveCode and pCode >= pGoLiveCode:
        vM = period_metrics(pDb, pUserId, pCode)
        return {"Income": vM["Income"], "PartnerNet": vM["PartnerNet"], "RoutineExpense": vM["RoutineExpense"],
                "Source": "recorded"}
    return None


def go_live_code(pDb) -> str | None:
    vG = prd.get_global_config(pDb)
    if not vG.get("DGOLIVE"):
        return None
    return prd.ensure_period(pDb, wib_date(vG["DGOLIVE"]))["VPERIODCD"]


def average_surplus(pDb, pUserId: int, pCode: str) -> dict:
    """Formula F.1-F.3: rata-rata maks. 3 periode LENGKAP terakhir sebelum pCode.
    Periode berjalan (belum selesai) dilewati, sehingga rencana periode depan memakai 3 periode lengkap terakhir."""
    sGoLive = go_live_code(pDb)
    sCur = prd.current_period(pDb)["VPERIODCD"]
    aRows = []
    for k in range(1, nAVG_PERIODS + 3):
        sPrev = prd.add_months(pCode, -k)
        if sPrev >= sCur:
            continue
        vVal = _base_values(pDb, pUserId, sPrev, sGoLive)
        if vVal:
            aRows.append(dict(vVal, Period=sPrev))
        if len(aRows) == nAVG_PERIODS:
            break
    iN = len(aRows)
    if iN == 0:
        return {"Periods": [], "Count": 0, "AvgIncome": None, "AvgRoutine": None, "AvgSurplus": None, "Limited": True}
    dInc = sum((r["Income"] + r["PartnerNet"] for r in aRows), dZERO) / iN
    dRout = sum((r["RoutineExpense"] for r in aRows), dZERO) / iN
    q = Decimal("0.01")
    return {"Periods": aRows, "Count": iN, "AvgIncome": dInc.quantize(q), "AvgRoutine": dRout.quantize(q),
            "AvgSurplus": (dInc - dRout).quantize(q), "Limited": iN < nAVG_PERIODS}
