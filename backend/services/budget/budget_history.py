# =========================
# BUDGET VS ACTUAL MULTI-PERIODE (/api/budgets/history) - laporan hanya-baca
# Baris = kategori EXPENSE, kolom = periode (sejak go-live, maks. 12 terakhir s.d. periode berjalan).
#   Budget(kategori, periode) = budget kategori di Plan periode itu (Plan belum disimpan = salinan, ditandai)
#   Actual(kategori, periode) = Σ belanja rutin kategori itu (MANUAL + RECUR + SPLIT + TRFFEE)
#   Selisih = Budget − Actual (positif = hemat) ; Realisasi % = Actual ÷ Budget
#   Rata-rata = hanya periode LENGKAP (sudah berakhir) yang ada belanja rutinnya; periode berjalan & periode kosong
#   tidak ikut agar tidak menurunkan rata-rata
# Ringkasan per periode: Expense Cap, belanja rutin, pemasukan, transfer pasangan, cicilan, tabungan.
#   Periode yang sudah di-Close memakai angka snapshot closing (sama dengan Export & Overview).
#   Tabungan: Deposited (setoran, dibandingkan dengan target) & UsedPlanned (dipakai sesuai rencana) terpisah.
# =========================
from decimal import ROUND_HALF_UP, Decimal

from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date
from services.budget import budget_service as bs
from services.budget.plan_metrics import (
    _snapshots,
    go_live_code,
    period_metrics,
    routine_by_category,
)
from services.period import period_service as prd
from services.transaction.txn_common import TxnError, partner_of

aCOUNTS = (3, 6, 12)


def _avg(aValues: list[Decimal]) -> Decimal | None:
    if not aValues:
        return None
    return (sum(aValues, dZERO) / len(aValues)).quantize(Decimal(1), ROUND_HALF_UP)


def _summary(pDb, pUserId: int, pCode: str, vSnap: dict | None) -> dict:
    """Angka ringkasan satu periode: snapshot closing jika ada, selain itu hitung langsung."""
    if vSnap and vSnap.get("BHISTORIC") != "Y" and vSnap.get("MEXPCAP") is not None:
        return {"Cap": to_dec(vSnap["MEXPCAP"]), "Routine": to_dec(vSnap.get("MROUTEXP")),
                "Income": to_dec(vSnap.get("MINCOME")), "PartnerNet": to_dec(vSnap.get("MPARTNERNET")),
                "Debt": to_dec(vSnap.get("MDEBTEXP")), "SaveTarget": to_dec(vSnap.get("MSAVETGT")),
                "Deposited": to_dec(vSnap["MSAVEIN"] if vSnap.get("MSAVEIN") is not None else vSnap.get("MSAVEACT")),
                "UsedPlanned": to_dec(vSnap.get("MSAVEUSED")), "FromSnapshot": True}
    vCap = bs.expense_cap(pDb, pUserId, pCode)
    vM = period_metrics(pDb, pUserId, pCode)
    return {"Cap": vCap["Cap"], "Routine": vM["RoutineExpense"], "Income": vM["Income"],
            "PartnerNet": vM["PartnerNet"], "Debt": vM["DebtExpense"], "SaveTarget": vCap["SaveTarget"],
            "Deposited": vM["Deposited"], "UsedPlanned": vM["UsedPlanned"], "FromSnapshot": False}


def history(pDb, pUser: dict, pOwner: str, pCount: int) -> dict:
    if pCount not in aCOUNTS:
        raise TxnError(422, "Number of periods must be 3, 6 or 12")
    sGoLive = go_live_code(pDb)
    vPartner = partner_of(pDb, pUser)
    vOwner = vPartner if pOwner == "partner" and vPartner else pUser
    iUid = vOwner["IUSERID"]
    if not sGoLive:
        return {"GoLive": None, "Periods": [], "Rows": []}

    sCur = prd.current_period(pDb)["VPERIODCD"]
    sFrom = max(sGoLive, prd.add_months(sCur, -(pCount - 1)))
    aP = list(pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$gte": sFrom, "$lte": sCur}}).sort("VPERIODCD", 1))
    dToday = today_wib()
    vSnaps = _snapshots(pDb, iUid)

    aPeriods, aBudgets, aActuals = [], [], []
    for vP in aP:
        sCode = vP["VPERIODCD"]
        vPlan = bs.plan_values(pDb, iUid, sCode)
        vSum = _summary(pDb, iUid, sCode, vSnaps.get(sCode))
        bComplete = wib_date(vP["DEND"]) < dToday
        # Rata-rata: hanya periode yang sudah selesai DAN ada belanja rutinnya (periode kosong tidak ikut)
        bInAvg = bComplete and vSum["Routine"] > 0
        aPeriods.append({
            "Code": sCode, "Label": vP["VLABEL"], "Status": vP["VSTATUS"], "IsCurrent": sCode == sCur,
            "Start": wib_date(vP["DSTART"]).isoformat(), "End": wib_date(vP["DEND"]).isoformat(),
            "Complete": bComplete, "InAverage": bInAvg, "PlanSaved": vPlan["Saved"],
            **{k: (out(v) if isinstance(v, Decimal) else v) for k, v in vSum.items()},
            "CapUsedPct": float((vSum["Routine"] / vSum["Cap"] * 100).quantize(Decimal(1)))
            if vSum["Cap"] > 0 else None,
        })
        aBudgets.append(vPlan["Budgets"])
        aActuals.append(routine_by_category(pDb, iUid, sCode))

    # Kategori yang punya budget atau realisasi di salah satu periode (urut abjad)
    aIds = {i for v in aBudgets + aActuals for i in v}
    aCats = list(pDb[bs.sCOL_C].find({"ICATID": {"$in": list(aIds)}, "VCATTYPE": "EXPENSE"}).sort("VCATNM", 1))
    aRows = []
    for c in aCats:
        iCat = c["ICATID"]
        aCells, aAvgA, aAvgB = [], [], []
        dTotA, dTotB, bAnyB = dZERO, dZERO, False
        for i, vPer in enumerate(aPeriods):
            dB = aBudgets[i].get(iCat)
            dA = aActuals[i].get(iCat, dZERO)
            aCells.append({"Budget": out(dB) if dB is not None else None, "Actual": out(dA),
                           "Over": dB is not None and dA > dB})
            dTotA += dA
            if dB is not None:
                dTotB += dB
                bAnyB = True
            if vPer["InAverage"]:
                aAvgA.append(dA)
                if dB is not None:
                    aAvgB.append(dB)
        dAvgA, dAvgB = _avg(aAvgA), _avg(aAvgB)
        aRows.append({
            "CategoryId": iCat, "Name": c["VCATNM"], "Cells": aCells,
            "TotalBudget": out(dTotB) if bAnyB else None, "TotalActual": out(dTotA),
            "AvgActual": out(dAvgA) if dAvgA is not None else None,
            "AvgBudget": out(dAvgB) if dAvgB is not None else None,
            # Saran: budget rata-rata lebih dari 10% di atas realisasi rata-rata (min. 2 periode lengkap)
            "Loose": bool(dAvgA is not None and dAvgB and len(aAvgA) >= 2 and dAvgB > dAvgA * Decimal("1.1")),
            "Tight": bool(dAvgA is not None and dAvgB and len(aAvgA) >= 2 and dAvgA > dAvgB),
        })

    nComplete = sum(1 for p in aPeriods if p["InAverage"])
    return {
        "GoLive": sGoLive, "Owner": "me" if iUid == pUser["IUSERID"] else "partner",
        "OwnerName": vOwner.get("VDISPNAME") or vOwner["VUSERNAME"],
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "Count": pCount, "Complete": nComplete, "Periods": aPeriods, "Rows": aRows,
    }
