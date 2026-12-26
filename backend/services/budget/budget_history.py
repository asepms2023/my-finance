# =========================
# BUDGET VS ACTUAL MULTI-PERIODE (/api/budgets/history) - laporan hanya-baca
# Kolom = periode From–To: dari go-live (lalu, Budget | Actual) s.d. 11 periode ke depan (proyeksi, Budget saja).
# Default: periode berjalan + 11 ke depan. Semua baris punya Budget & Actual:
#   Income        : Expected income (flat, bergulir)          | income tercatat
#   Partner       : rata-rata 3 periode (otomatis)            | transfer bersih tercatat
#   Installments  : tagihan periode itu (basis uang keluar)   | dibayar di periode itu
#   Savings       : target tabungan                           | setoran ke goal
#   Everyday      : Expense Cap (proyeksi: income ± partner − cicilan − tabungan) | belanja rutin
#   Kategori      : batas kategori (bergulir)                 | belanja kategori
#   Budget(kategori, periode) = budget kategori di Plan periode itu (Plan belum disimpan = salinan, ditandai)
#   Actual(kategori, periode) = Σ belanja rutin kategori itu (MANUAL + RECUR + SPLIT + TRFFEE)
#   Selisih = Budget − Actual (positif = hemat) ; Realisasi % = Actual ÷ Budget
#   Rata-rata = hanya periode LENGKAP (sudah berakhir) yang ada belanja rutinnya; periode berjalan & periode kosong
#   tidak ikut agar tidak menurunkan rata-rata
# Ringkasan per periode: Expense Cap, belanja rutin, pemasukan, transfer pasangan, cicilan, tabungan.
#   Periode yang sudah di-Close memakai angka snapshot closing (sama dengan Export & Overview).
#   Tabungan: Deposited (setoran, dibandingkan dengan target) & UsedPlanned (dipakai sesuai rencana) terpisah.
# =========================
import re
from decimal import ROUND_HALF_UP, Decimal

from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date
from services.advisor.advisor_service import debt_plan_map
from services.budget import budget_service as bs
from services.budget.budget_suggest import fit_to_cap, suggestions
from services.budget.plan_metrics import (
    _snapshots,
    go_live_code,
    period_metrics,
    routine_by_category,
)
from services.goal.goal_service import goal_balances, share_of
from services.period import period_service as prd
from services.transaction.txn_common import TxnError, partner_of

aCOUNTS = (3, 6, 12)
nAHEAD = 3       # periode berjalan + 3 ke depan (permintaan user, Des 2026)
nMAX_SPAN = 24   # maks. kolom sekali tampil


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
    return {"Cap": vCap["Cap"], "Routine": vM["RoutineExpense"] + vCap["GoalOver"], "Income": vM["Income"],
            "PartnerNet": vM["PartnerNet"], "Debt": vM["DebtExpense"], "SaveTarget": vCap["SaveTarget"],
            "Deposited": vM["Deposited"], "UsedPlanned": vM["UsedPlanned"], "FromSnapshot": False}


def _future_summary(pDb, pUserId: int, pCode: str, pPlan: dict, pDebt: Decimal) -> dict:
    """Proyeksi periode depan: hanya Budget. Partner yang biasanya diterima belum dihitung (belum pasti masuk)."""
    dSave = pPlan["SaveTarget"] or dZERO
    dPar = min(dZERO, pPlan["PlannedPartner"])
    dCap = max(dZERO, pPlan["ExpectedIncome"] + dPar - pDebt - dSave)
    return {"Cap": dCap, "Routine": None, "Income": None, "PartnerNet": None, "Debt": None, "SaveTarget": dSave,
            "Deposited": None, "UsedPlanned": None, "FromSnapshot": False}


def _early_paid(pDb, pUid: int, pCode: str) -> Decimal:
    """Pembayaran di periode pCode untuk tagihan yang jatuh tempo di periode sesudahnya."""
    aPays = list(pDb["MYFFAFIN_TXNPAYMENTS"].find({"IUSERID": pUid, "VPERIODCD": pCode, "VSTATUS": "VALID"},
                                                  {"ISCHEDID": 1, "MPAYAMT": 1}))
    if not aPays:
        return dZERO
    vLater = {s["ISCHEDID"] for s in pDb["MYFFAFIN_TXNSCHEDS"].find(
        {"ISCHEDID": {"$in": [p["ISCHEDID"] for p in aPays]}, "VPERIODCD": {"$gt": pCode}}, {"ISCHEDID": 1})}
    return sum((to_dec(p["MPAYAMT"]) for p in aPays if p["ISCHEDID"] in vLater), dZERO)


def history(pDb, pUser: dict, pOwner: str, pCount: int | None = None, pFrom: str | None = None,
            pTo: str | None = None) -> dict:
    sGoLive = go_live_code(pDb)
    vPartner = partner_of(pDb, pUser)
    vOwner = vPartner if pOwner == "partner" and vPartner else pUser
    iUid = vOwner["IUSERID"]
    if not sGoLive:
        return {"GoLive": None, "Periods": [], "Rows": []}

    sCur = prd.current_period(pDb)["VPERIODCD"]
    sMax = prd.add_months(sCur, nAHEAD)
    for sCode in (pFrom, pTo):
        if sCode and not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", sCode):
            raise TxnError(422, "Period must look like 2026-11")
    if pFrom or pTo:
        sFrom, sTo = pFrom or sCur, pTo or sMax
    elif pCount:
        if pCount not in aCOUNTS:
            raise TxnError(422, "Number of periods must be 3, 6 or 12")
        sFrom, sTo = prd.add_months(sCur, -(pCount - 1)), sCur
    else:
        sFrom, sTo = sCur, sMax
    sFrom, sTo = max(sGoLive, sFrom), min(sMax, sTo)
    if sFrom > sTo:
        raise TxnError(422, "From must be before To")
    if prd.code_diff(sTo, sFrom) + 1 > nMAX_SPAN:
        raise TxnError(422, f"Choose at most {nMAX_SPAN} periods")
    aCodes = [prd.add_months(sFrom, k) for k in range(prd.code_diff(sTo, sFrom) + 1)]
    vP = {p["VPERIODCD"]: p for p in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$in": aCodes}})}
    dToday = today_wib()
    vSnaps = _snapshots(pDb, iUid)
    vDebt = debt_plan_map(pDb, iUid)

    vMemo = {}
    aFixed = {c["ICATID"] for c in pDb[bs.sCOL_C].find({"VCATTYPE": "EXPENSE", "BFIXED": "Y"}, {"ICATID": 1})}

    def one(sCode: str) -> tuple[dict, dict, dict | None]:
        """(kolom periode, budget kategori, actual kategori) satu periode; dihitung sekali."""
        if sCode in vMemo:
            return vMemo[sCode]
        vPer = vP.get(sCode) or prd.period_by_code(pDb, sCode)
        bFuture = sCode > sCur
        vPlan = bs.plan_values(pDb, iUid, sCode)
        dDebtB = vDebt.get(sCode, dZERO)
        vSum = _future_summary(pDb, iUid, sCode, vPlan, dDebtB) if bFuture else \
            _summary(pDb, iUid, sCode, vSnaps.get(sCode))
        bComplete = bool(vPer) and wib_date(vPer["DEND"]) < dToday
        # Rata-rata: hanya periode yang sudah selesai DAN ada belanja rutinnya (periode kosong tidak ikut)
        bInAvg = bComplete and (vSum["Routine"] or dZERO) > 0
        # Proyeksi: batas kategori bergulir; jika totalnya > cap periode itu, kategori fleksibel dikecilkan (Fit to cap)
        vBud, dFactor = fit_to_cap(vPlan["Budgets"], aFixed, vSum["Cap"]) if bFuture else (vPlan["Budgets"], 1)
        dNA = vSum["Cap"] - sum(vBud.values(), dZERO)
        # Periode go-live belum punya periode sebelumnya → budget partner tidak ada (bukan 0, agar rata-rata tidak tertarik ke 0)
        dPartnerB = None if sCode <= sGoLive else vPlan["PlannedPartner"]
        # Penyesuaian = selisih antara Belanja sehari-hari dan (Pemasukan + Pasangan − Cicilan − Tabungan) di kolom
        # Anggaran, supaya kolomnya bisa dijumlah: pemasukan aktual di atas rencana, kiriman pasangan yang belum
        # masuk, lebih belanja periode lalu (penalti), sisa periode lalu yang dibawa.
        dAdj = vSum["Cap"] - (vPlan["ExpectedIncome"] + (dPartnerB or dZERO) - dDebtB - (vSum["SaveTarget"] or dZERO))
        aAdj = []
        if bFuture:
            if dPartnerB and dPartnerB > 0:
                aAdj.append({"Kind": "PartnerLater", "Amount": out(-dPartnerB)})
        else:
            vX = bs.expense_cap(pDb, iUid, sCode)
            for sKind, dVal in (("ExtraIncome", vX["IncomeBasis"] - vPlan["ExpectedIncome"]),
                                ("Partner", vX["PartnerBasis"] - (dPartnerB or dZERO)),
                                ("Penalty", -vX["Penalty"]), ("Carry", vX["CarryIn"])):
                if dVal != 0:
                    aAdj.append({"Kind": sKind, "Amount": out(dVal)})
        dB = {"Income": vPlan["ExpectedIncome"], "Partner": dPartnerB,
              "Installments": dDebtB,
              "Savings": vSum["SaveTarget"], "Adjust": dAdj if dAdj != 0 else None,
              "Everyday": vSum["Cap"], "NotAssigned": dNA}
        dA = {"Income": vSum["Income"], "Partner": vSum["PartnerNet"], "Installments": vSum["Debt"],
              "Savings": vSum["Deposited"], "Adjust": None, "Everyday": vSum["Routine"], "NotAssigned": None}
        vCol = {
            "Code": sCode, "Label": vPer["VLABEL"] if vPer else sCode,
            "Status": vPer["VSTATUS"] if vPer else "OPEN", "IsCurrent": sCode == sCur,
            "Kind": "future" if bFuture else ("current" if sCode == sCur else "past"),
            "Start": wib_date(vPer["DSTART"]).isoformat() if vPer else None,
            "End": wib_date(vPer["DEND"]).isoformat() if vPer else None,
            "Complete": bComplete, "InAverage": bInAvg, "PlanSaved": vPlan["Saved"],
            "FitCut": float(((1 - dFactor) * 100).quantize(Decimal(1))) if dFactor < 1 else None,
            "Sum": {k: {"Budget": out(dB[k]) if dB[k] is not None else None,
                        "Actual": out(dA[k]) if dA[k] is not None else None} for k in dB},
            "UsedPlanned": out(vSum["UsedPlanned"]) if vSum["UsedPlanned"] is not None else None,
            "AdjustParts": aAdj,
            # cicilan periode DEPAN yang dibayar lebih awal di periode ini (ikut di baris Cicilan periode ini)
            "EarlyPaid": out(_early_paid(pDb, iUid, sCode)) if not bFuture else None,
            "CapUsedPct": float((vSum["Routine"] / vSum["Cap"] * 100).quantize(Decimal(1)))
            if vSum["Routine"] is not None and vSum["Cap"] > 0 else None,
        }
        vMemo[sCode] = (vCol, vBud, None if bFuture else routine_by_category(pDb, iUid, sCode))
        return vMemo[sCode]

    aPeriods, aBudgets, aActuals = [], [], []
    for sCode in aCodes:
        vCol, vBud, vAct = one(sCode)
        aPeriods.append(vCol)
        aBudgets.append(vBud)
        aActuals.append(vAct)
    # Average = 3 periode SELESAI terakhir (sejak go-live), tidak tergantung filter From–To
    aAvgCodes = []
    sK = prd.add_months(sCur, -1)
    while sK >= sGoLive and len(aAvgCodes) < 3:
        if one(sK)[0]["InAverage"]:
            aAvgCodes.append(sK)
        sK = prd.add_months(sK, -1)
    aAvg = [vMemo[k] for k in aAvgCodes]
    vSug = suggestions(pDb, iUid, sCur, lambda k: bs.plan_values(pDb, iUid, k)["Budgets"])

    # Kategori yang punya budget atau realisasi di salah satu periode (urut abjad)
    aIds = {i for v in aBudgets + [a for a in aActuals if a] + [x[2] or {} for x in aAvg] for i in v}
    aCats = list(pDb[bs.sCOL_C].find({"ICATID": {"$in": list(aIds)}, "VCATTYPE": "EXPENSE"}).sort("VCATNM", 1))
    aRows = []
    for c in aCats:
        iCat = c["ICATID"]
        aCells, aAvgA, aAvgB = [], [], []
        for i in range(len(aPeriods)):
            dBud = aBudgets[i].get(iCat)
            dAct = None if aActuals[i] is None else aActuals[i].get(iCat, dZERO)
            aCells.append({"Budget": out(dBud) if dBud is not None else None,
                           "Actual": out(dAct) if dAct is not None else None,
                           "Over": dBud is not None and dAct is not None and dAct > dBud})
        for _, vBud, vAct in aAvg:
            aAvgA.append((vAct or {}).get(iCat, dZERO))
            if vBud.get(iCat) is not None:
                aAvgB.append(vBud[iCat])
        dAvgA, dAvgB = _avg(aAvgA), _avg(aAvgB)
        aRows.append({
            "CategoryId": iCat, "Name": c["VCATNM"], "Fixed": c.get("BFIXED") == "Y", "Cells": aCells,
            "Suggest": out(vSug[iCat]["Suggest"]) if vSug.get(iCat, {}).get("Suggest") is not None else None,
            "SuggestFrom": vSug.get(iCat, {}).get("From"),
            "Flag": vSug.get(iCat, {}).get("Flag"),  # sama dengan Category budgets (aturan #13)
            "AvgActual": out(dAvgA) if dAvgA is not None else None,
            "AvgBudget": out(dAvgB) if dAvgB is not None else None,
        })

    # Rata-rata baris ringkasan (periode lengkap saja)
    vSumAvg = {}
    for k in ("Income", "Partner", "Installments", "Savings", "Everyday"):
        aA = [to_dec(x[0]["Sum"][k]["Actual"]) for x in aAvg if x[0]["Sum"][k]["Actual"] is not None]
        aB = [to_dec(x[0]["Sum"][k]["Budget"]) for x in aAvg if x[0]["Sum"][k]["Budget"] is not None]
        vSumAvg[k] = {"Budget": out(_avg(aB)) if aB else None, "Actual": out(_avg(aA)) if aA else None}

    vGoals = _goal_projection(pDb, iUid, sCur, aPeriods)
    nComplete = len(aAvg)
    return {
        "GoLive": sGoLive, "Owner": "me" if iUid == pUser["IUSERID"] else "partner",
        "OwnerName": vOwner.get("VDISPNAME") or vOwner["VUSERNAME"],
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "From": sFrom, "To": sTo, "Current": sCur, "Min": sGoLive, "Max": sMax,
        "Options": [{"Code": prd.add_months(sGoLive, k), "Label": prd.add_months(sGoLive, k)}
                    for k in range(prd.code_diff(sMax, sGoLive) + 1)],
        "Goals": vGoals,
        "Complete": nComplete, "AvgPeriods": aAvgCodes, "Periods": aPeriods, "Rows": aRows, "SumAvg": vSumAvg,
    }


def _goal_projection(pDb, pUid: int, pCur: str, aPeriods: list[dict]) -> dict | None:
    """Saldo goal (bagian user) diproyeksikan: saldo sekarang + target tabungan tiap periode ke depan.
    Asumsi: seluruh target tabungan benar-benar disetor ke goal. Juga kapan semua goal / dana darurat tercapai."""
    aG = [g for g in pDb["MYFFAFIN_MSTGOALS"].find({"VSTATUS": "ACTIVE"}) if share_of(g, pUid) > 0]
    if not aG:
        return None
    vBal = goal_balances(pDb, [g["IGOALID"] for g in aG])
    dBal = sum((to_dec(vBal.get(g["IGOALID"], 0)) * share_of(g, pUid) for g in aG), dZERO)
    from services.goal.goal_items import effective_target
    from services.goal.goal_progress import item_state, left_now
    vSt = item_state(pDb, aG, pCur)

    def need_bal(g):  # saldo yang harus dicapai: goal ber-pos = sisa bayar item (yang sudah dibayar tidak dihitung lagi)
        d = to_dec(vBal.get(g["IGOALID"], 0))
        return d + left_now(effective_target(pDb, g), d, vSt.get(g["IGOALID"]))
    dTarget = sum((need_bal(g) * share_of(g, pUid) for g in aG), dZERO)
    aEF = [g for g in aG if g.get("BEMERGENCY") == "Y"]
    dEfBal = sum((to_dec(vBal.get(g["IGOALID"], 0)) * share_of(g, pUid) for g in aEF), dZERO)
    dEfTarget = sum((need_bal(g) * share_of(g, pUid) for g in aEF), dZERO)
    dRun, sReach, sEfReach, dLastSave = dBal, None, None, dZERO
    dEfRun = dEfBal
    for p in aPeriods:
        if p["Kind"] == "past":
            p["Sum"]["Goals"] = {"Budget": None, "Actual": None}
            continue
        dSave = to_dec(p["Sum"]["Savings"]["Budget"] or 0)
        if p["Kind"] == "current":
            dAdd = max(dZERO, dSave - to_dec(p["Sum"]["Savings"]["Actual"] or 0))  # sisa target periode ini
            p["Sum"]["Goals"] = {"Budget": out(dRun + dAdd), "Actual": out(dBal)}
        else:
            dAdd = dSave
            p["Sum"]["Goals"] = {"Budget": out(dRun + dAdd), "Actual": None}
        dRun += dAdd
        dEfRun += dAdd  # anggap setoran didahulukan ke dana darurat
        dLastSave = dSave or dLastSave
        if sReach is None and dTarget > 0 and dRun >= dTarget:
            sReach = p["Code"]
        if sEfReach is None and dEfTarget > 0 and dEfRun >= dEfTarget:
            sEfReach = p["Code"]
    sLast = aPeriods[-1]["Code"] if aPeriods else pCur

    def after(dLeft: Decimal) -> str | None:
        if dLeft <= 0:
            return sLast
        if dLastSave <= 0:
            return None
        nMonths = int((dLeft / dLastSave).to_integral_value(rounding="ROUND_CEILING"))
        # lebih dari 30 tahun: tanggal sejauh itu tidak berarti, tampilkan "lebih dari 30 tahun" saja
        return "OVER30" if nMonths > 360 else prd.add_months(sLast, nMonths)

    sReachBy = sReach or after(dTarget - dRun)
    return {"Balance": out(dBal), "Target": out(dTarget), "ReachBy": sReachBy,
            # informasi saja: setoran per bulan agar sisa target tercapai dalam 25 tahun
            "Need25y": out((max(dZERO, dTarget - dBal) / 300).quantize(Decimal(1))) if sReachBy == "OVER30" else None,
            "ReachInView": sReach is not None, "EfBalance": out(dEfBal) if aEF else None,
            "EfTarget": out(dEfTarget) if aEF else None,
            "EfReachBy": (sEfReach or after(dEfTarget - dEfRun)) if aEF else None, "EfReachInView": sEfReach is not None}
