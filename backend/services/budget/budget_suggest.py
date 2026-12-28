# =========================
# USULAN BATAS KATEGORI (Tahap D) - hanya MENGISI kotak; tersimpan setelah user menekan Save
#   Usulan  = ROUNDUP(rata-rata belanja kategori 3 periode SELESAI terakhir, tanpa one-off, 10.000)
#             Belum ada periode selesai: sudah keluar + (belanja tanpa one-off ÷ hari berjalan) × sisa hari
#   Tanda   = "tight": belanja > batas 2 periode selesai berturut-turut (batas terlalu ketat)
#             "loose": belanja < 60% batas 3 periode selesai berturut-turut (batas terlalu longgar)
#   Fit to cap: total batas > cap → kategori fleksibel (Fixed kosong) dikecilkan proporsional, dibulatkan ke bawah
#             5.000; kategori Fixed (Family, Subscriptions, Bills) tidak dipotong.
# =========================
from decimal import ROUND_CEILING, ROUND_FLOOR, Decimal

from core.money import dZERO, to_dec
from core.timeutil import today_wib, wib_date
from services.budget.plan_metrics import go_live_code, routine_by_category
from services.period import period_service as prd

dROUND_UP = Decimal(10_000)
dROUND_FIT = Decimal(5_000)
dLOOSE = Decimal("0.6")


def round_up(pVal: Decimal) -> Decimal:
    return (pVal / dROUND_UP).quantize(Decimal(1), ROUND_CEILING) * dROUND_UP if pVal > 0 else dZERO


def finished_codes(pDb, pUserId: int, pCode: str, pMax: int = 3) -> list[str]:
    """Periode SELESAI (sudah berakhir & ada belanja) terbaru sebelum pCode, sejak go-live (terbaru dulu)."""
    sGoLive = go_live_code(pDb)
    dToday = today_wib()
    aOut, sK = [], prd.add_months(pCode, -1)
    while sGoLive and sK >= sGoLive and len(aOut) < pMax:
        vP = prd.period_by_code(pDb, sK)
        if vP and wib_date(vP["DEND"]) < dToday and routine_by_category(pDb, pUserId, sK):
            aOut.append(sK)
        sK = prd.add_months(sK, -1)
    return aOut


def fit_to_cap(pBudgets: dict, pFixed: set, pCap: Decimal) -> tuple[dict, Decimal]:
    """(batas setelah dipotong, faktor). Faktor 1 = tidak perlu dipotong."""
    dFixed = sum((v for k, v in pBudgets.items() if k in pFixed), dZERO)
    dFlex = sum((v for k, v in pBudgets.items() if k not in pFixed), dZERO)
    if dFixed + dFlex <= pCap or dFlex <= 0:
        return dict(pBudgets), Decimal(1)
    dFactor = max(dZERO, (pCap - dFixed) / dFlex)
    return ({k: v if k in pFixed else (v * dFactor / dROUND_FIT).quantize(Decimal(1), ROUND_FLOOR) * dROUND_FIT
             for k, v in pBudgets.items()}, dFactor)


def lumpy_due(pDb, pUserId: int, pCode: str) -> list[dict]:
    """Template pengeluaran berulang tiap N bulan (N > 1) milik user yang jatuh tempo di periode pCode."""
    from services.recurring.recurring_item import _date_in_period  # noqa: PLC0415
    from services.recurring.recurring_template import describe, is_due_month  # noqa: PLC0415
    vP = prd.period_by_code(pDb, pCode)
    if not vP:
        return []
    dS, dE = wib_date(vP["DSTART"]), wib_date(vP["DEND"])
    aOut = []
    vW = {w["IWALLETID"]: w for w in pDb["MYFFAFIN_MSTWALLETS"].find({}, {"IWALLETID": 1, "VWALLETNM": 1})}
    vC = {c["ICATID"]: c for c in pDb["MYFFAFIN_MSTCATEGRS"].find({}, {"ICATID": 1, "VCATNM": 1})}
    for r in pDb["MYFFAFIN_MSTRECURS"].find({"IUSERID": pUserId, "VTRANSTYPE": "EXPENSE", "BACTIVE": "Y",
                                           "IEVERYM": {"$gt": 1}}):
        dDue = _date_in_period(dS, dE, r["IDAYOFMO"])
        if not dDue or dDue < wib_date(r["DSTART"]) or (r.get("DEND") and dDue > wib_date(r["DEND"])):
            continue
        if is_due_month(r, dDue):
            aOut.append({"Name": describe(pDb, r, vW, vC), "Amount": to_dec(r["MAMOUNT"]), "Every": int(r["IEVERYM"]),
                         "CategoryId": r.get("ICATID"), "Due": dDue.isoformat()})
    return aOut


def suggestions(pDb, pUserId: int, pCode: str, pBudgetsOf) -> dict:
    """{ICATID: {...}} untuk semua kategori EXPENSE. pBudgetsOf(code) -> batas kategori periode itu."""
    from services.budget.budget_service import sCOL_C  # hindari import melingkar
    aDone = finished_codes(pDb, pUserId, pCode)
    vAct = {k: routine_by_category(pDb, pUserId, k, pCore=True) for k in aDone}
    vBud = {k: pBudgetsOf(k) for k in aDone}
    # tengah periode (belum ada periode selesai): kecepatan belanja periode ini
    vPace = None
    if not aDone:
        vP = prd.period_by_code(pDb, pCode)
        dToday = today_wib()
        if vP and wib_date(vP["DSTART"]) <= dToday <= wib_date(vP["DEND"]):
            nGone = (dToday - wib_date(vP["DSTART"])).days + 1
            nLeft = (wib_date(vP["DEND"]) - dToday).days
            vAll = routine_by_category(pDb, pUserId, pCode)
            vCore = routine_by_category(pDb, pUserId, pCode, pCore=True)
            vPace = {k: (vAll[k], vCore.get(k, dZERO), nGone, nLeft) for k in vAll}
    vDue = lumpy_due(pDb, pUserId, pCode)  # tagihan tiap N bulan yang jatuh tempo di periode ini -> nominal penuh
    vOut = {}
    for c in pDb[sCOL_C].find({"VCATTYPE": "EXPENSE"}, {"ICATID": 1, "BFIXED": 1}):
        i = c["ICATID"]
        aHist = [{"Period": k, "Budget": vBud[k].get(i), "Actual": vAct[k].get(i, dZERO)} for k in aDone]
        if aDone:
            dAvg = sum((h["Actual"] for h in aHist), dZERO) / len(aDone)
            dSug, sFrom = round_up(dAvg), f"average of {len(aDone)} finished period(s), without one-off"
        elif vPace and i in vPace:
            dAll, dCore, nGone, nLeft = vPace[i]
            bFixed = c.get("BFIXED") == "Y"
            dAvg = None
            dSug = round_up(dAll if bFixed else dAll + dCore / nGone * nLeft)
            sFrom = "spent so far (fixed)" if bFixed else f"spent so far + daily pace × {nLeft} days left"
        else:
            dAvg, dSug, sFrom = None, None, None
        dLump = sum((d["Amount"] for d in vDue if d["CategoryId"] == i), dZERO)
        if dLump > 0:
            dSug = round_up((dAvg or dZERO) + dLump) if aDone else round_up(max(dSug or dZERO, dLump))
            sFrom = (sFrom + " + " if sFrom else "") + "bill every few months due this period"
        # tanda dari periode selesai terbaru ke belakang
        aB = [h for h in aHist if h["Budget"] is not None]
        sFlag = None
        if len(aHist) >= 2 and all(h["Budget"] is not None and h["Actual"] > h["Budget"] for h in aHist[:2]):
            sFlag = "tight"
        elif len(aHist) >= 3 and len(aB) == len(aHist) and all(h["Actual"] < dLOOSE * h["Budget"] for h in aHist[:3]):
            sFlag = "loose"
        vOut[i] = {"Suggest": dSug, "From": sFrom, "Avg": dAvg, "Flag": sFlag, "Fixed": c.get("BFIXED") == "Y",
                   "History": aHist}
    return vOut
