# =========================
# OVERVIEW - data grafik Analisa (dimuat terpisah, hanya saat bagian Analisa dibuka)
#   a. Income vs expense per periode     b. Pengeluaran per kategori (periode ini vs lalu)
#   c. Laju belanja harian (kumulatif)    e. Cicilan 6 periode ke depan
#   f. Tren uang (Total & Net) dari snapshot Period Closing + posisi sekarang
# scope "me" = user login; "kita" = berdua (transfer antar pasangan saling meniadakan)
# =========================
from decimal import Decimal

from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date
from services.advisor.advisor_service import (
    SafeLimitCalc,
    _ending_in,
    debt_plan_map,
    label_map,
)
from services.budget.budget_service import expense_cap
from services.budget.plan_metrics import (
    _base_values,
    aROUTINE,
    go_live_code,
    period_metrics,
    refund_ids,
    refund_target,
)
from services.period import period_service as prd
from services.transaction.txn_common import partner_of

nMAX_PERIODS = 24
nDEBT_AHEAD = 6


def _users(pDb, pUser: dict, pScope: str) -> list:
    vPartner = partner_of(pDb, pUser)
    return [pUser, vPartner] if pScope == "kita" and vPartner else [pUser]


def _historic_debt(pDb, pUserIds: list, pCodes: list) -> dict:
    """{periode: Σ cicilan lunas historis} — cicilan yang dibayar sebelum go-live (dari Initial Setup langkah 4).
    Ringkasan riwayat hanya berisi belanja rutin TANPA cicilan, jadi cicilan ini ditambahkan agar bar
    "Money out" sebelum go-live sebanding dengan periode sesudahnya (yang sudah termasuk cicilan)."""
    vOut = {}
    for v in pDb["MYFFAFIN_TXNSCHEDS"].find({"IUSERID": {"$in": pUserIds}, "VPERIODCD": {"$in": pCodes},
                                             "BHISTORIC": "Y", "VSTATUS": "ACTIVE"},
                                            {"VPERIODCD": 1, "MCONFAMT": 1, "MBASEAMT": 1}):
        dAmt = to_dec(v.get("MCONFAMT") if v.get("MCONFAMT") is not None else v.get("MBASEAMT"))
        vOut[v["VPERIODCD"]] = vOut.get(v["VPERIODCD"], dZERO) + dAmt
    return vOut


def _split_net(pDb, aUsers: list, sCode: str):
    """Selisih karena split bill satu orang di periode itu (sama dengan SplitNet di Income & Expense):
    pelunasan diterima − pelunasan dibayar − talangan + bagian saya yang dibayar pasangan dulu.
    Menjembatani 'net' (penghasilan − pengeluaran) dengan 'Left over' (uang dompet). Untuk berdua (Kita) = 0."""
    if len(aUsers) != 1:
        return dZERO
    iMe = aUsers[0]["IUSERID"]
    dNet = dZERO
    for v in pDb["MYFFAFIN_TXNTRANSFRS"].find({"VTRFTYPE": "SETTLE", "VSTATUS": "ACTIVE", "VPERIODCD": sCode,
                                               "$or": [{"IUSERID": iMe}, {"ITOUSERID": iMe}]}):
        dNet += to_dec(v["MAMOUNT"]) * (1 if v.get("ITOUSERID") == iMe else -1)
    for v in pDb["MYFFAFIN_TXNTRANS"].find({"IUSERID": iMe, "VTRANSTYPE": "ADVANCE", "VSTATUS": "ACTIVE",
                                            "VPERIODCD": sCode}, {"MAMOUNT": 1}):
        dNet -= to_dec(v["MAMOUNT"])
    for v in pDb["MYFFAFIN_TXNTRANS"].find({"IUSERID": iMe, "VTRANSTYPE": "EXPENSE", "VSOURCE": "SPLIT",
                                            "IWALLETID": None, "VSTATUS": "ACTIVE", "VPERIODCD": sCode},
                                           {"MAMOUNT": 1}):
        dNet += to_dec(v["MAMOUNT"])
    return dNet


def income_expense(pDb, aUsers: list, sCur: str, nPeriods: int) -> list:
    sGoLive = go_live_code(pDb)
    vHistDebt = _historic_debt(pDb, [u["IUSERID"] for u in aUsers],
                               [prd.add_months(sCur, -k) for k in range(nPeriods)])
    aRows = []
    for k in range(nPeriods - 1, -1, -1):
        sCode = prd.add_months(sCur, -k)
        dIn = dExp = dZERO
        sSource, bAny = "recorded", False
        for u in aUsers:
            if sGoLive and sCode >= sGoLive:
                vM = period_metrics(pDb, u["IUSERID"], sCode)
                dIn += vM["Income"] + vM["PartnerNet"]
                dExp += vM["RoutineExpense"] + vM["DebtExpense"] + vM["FromSavings"] + vM.get("GoalDirect", dZERO)
                bAny = True
            else:
                vB = _base_values(pDb, u["IUSERID"], sCode, sGoLive)
                if vB:  # ringkasan sebelum go-live: income & belanja rutin + cicilan lunas historis
                    dIn += vB["Income"] + vB["PartnerNet"]
                    dExp += vB["RoutineExpense"]
                    sSource, bAny = "history", True
        if sSource == "history":
            dExp += vHistDebt.get(sCode, dZERO)
        if bAny:
            aRows.append({"Period": sCode, "In": out(dIn), "Out": out(dExp), "Net": out(dIn - dExp),
                          "Source": sSource, "Running": sCode == sCur,
                          # hanya periode terakhir yang ditampilkan di ringkasan; periode lain tidak perlu query tambahan
                          "SplitNet": out(_split_net(pDb, aUsers, sCode)) if sSource == "recorded" and k == 0 else 0})
    vLabels = label_map(pDb, [r["Period"] for r in aRows])
    for r in aRows:
        r["Label"] = vLabels[r["Period"]]
    return aRows


def _daily_routine(pDb, aIds: list, sCode: str, dStart) -> tuple[dict, dict]:
    vDay, vCat = {}, {}
    for v in pDb["MYFFAFIN_TXNTRANS"].find({"IUSERID": {"$in": aIds}, "VPERIODCD": sCode, "VSTATUS": "ACTIVE",
                                           "VTRANSTYPE": "EXPENSE", "VSOURCE": {"$in": list(aROUTINE)}},
                                          {"DTRANSDT": 1, "MAMOUNT": 1, "ICATID": 1}):
        nDay = (wib_date(v["DTRANSDT"]) - dStart).days + 1
        dAmt = to_dec(v["MAMOUNT"])
        vDay[nDay] = vDay.get(nDay, dZERO) + dAmt
        vCat.setdefault(v.get("ICATID"), {})
        vCat[v.get("ICATID")][nDay] = vCat[v.get("ICATID")].get(nDay, dZERO) + dAmt
    # pengembalian (Reimbursement) mengurangi belanja di hari diterima, pada kategori yang diganti
    vRefund = refund_ids(pDb)
    if vRefund:
        for v in pDb["MYFFAFIN_TXNTRANS"].find({"IUSERID": {"$in": aIds}, "VPERIODCD": sCode, "VSTATUS": "ACTIVE",
                                               "VTRANSTYPE": "INCOME", "ICATID": {"$in": list(vRefund)}},
                                              {"DTRANSDT": 1, "MAMOUNT": 1, "ICATREF": 1}):
            nDay = (wib_date(v["DTRANSDT"]) - dStart).days + 1
            dAmt = to_dec(v["MAMOUNT"])
            iCat = refund_target(pDb, v)
            vDay[nDay] = vDay.get(nDay, dZERO) - dAmt
            vCat.setdefault(iCat, {})
            vCat[iCat][nDay] = vCat[iCat].get(nDay, dZERO) - dAmt
    return vDay, vCat


def pace_and_category(pDb, aUsers: list, sCur: str) -> tuple[dict, list]:
    aIds = [u["IUSERID"] for u in aUsers]
    vCur = prd.period_by_code(pDb, sCur)
    sPrev = prd.add_months(sCur, -1)
    vPrev = prd.period_by_code(pDb, sPrev)
    dCurStart = wib_date(vCur["DSTART"])
    nDays = (wib_date(vCur["DEND"]) - dCurStart).days + 1
    nToday = min(nDays, (today_wib() - dCurStart).days + 1)
    vDayNow, vCatNow = _daily_routine(pDb, aIds, sCur, dCurStart)
    bPrev = bool(vPrev) and (go_live_code(pDb) or sCur) <= sPrev
    vDayPrev, vCatPrev = _daily_routine(pDb, aIds, sPrev, wib_date(vPrev["DSTART"])) if bPrev else ({}, {})
    nPrevDays = (wib_date(vPrev["DEND"]) - wib_date(vPrev["DSTART"])).days + 1 if bPrev else 0

    aDays, dNow, dPrev = [], dZERO, dZERO
    for d in range(1, max(nDays, nPrevDays) + 1):
        dNow += vDayNow.get(d, dZERO)
        dPrev += vDayPrev.get(d, dZERO)
        aDays.append({"Day": d, "This": out(dNow) if d <= nToday else None,
                      "Last": out(dPrev) if bPrev and d <= nPrevDays else None})
    dCap = sum((expense_cap(pDb, i, sCur)["Cap"] for i in aIds), dZERO)
    dPrevSame = sum((v for d, v in vDayPrev.items() if d <= nToday), dZERO)
    vPace = {"Days": aDays, "Today": nToday, "Cap": out(dCap), "HasLast": bPrev,
             "ThisToDate": out(dNow if nToday >= nDays else sum((v for d, v in vDayNow.items() if d <= nToday), dZERO)),
             "LastToDate": out(dPrevSame) if bPrev else None}

    vNames = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    aCats = []
    for iCat in set(vCatNow) | set(vCatPrev):
        dThis = sum((v for d, v in vCatNow.get(iCat, {}).items() if d <= nToday), dZERO)
        dSame = sum((v for d, v in vCatPrev.get(iCat, {}).items() if d <= nToday), dZERO)
        dFull = sum(vCatPrev.get(iCat, {}).values(), dZERO)
        aCats.append({"Category": vNames.get(iCat, "Other"), "This": out(dThis), "LastSameDay": out(dSame),
                      "LastFull": out(dFull),
                      "ChangePct": out(((dThis - dSame) / dSame * 100).quantize(Decimal("0.1"))) if dSame > 0 else None})
    aCats.sort(key=lambda r: (r["This"], r["LastFull"]), reverse=True)
    return vPace, aCats


def debt_ahead(pDb, pUser: dict, aUsers: list, sCur: str) -> dict:
    aCodes = [prd.add_months(sCur, k) for k in range(nDEBT_AHEAD)]
    vMaps = [debt_plan_map(pDb, u["IUSERID"]) for u in aUsers]
    vEnd = {}
    for u in aUsers:
        for sCode, aNames in _ending_in(pDb, u["IUSERID"]).items():
            vEnd.setdefault(sCode, []).extend(aNames)
    vCalc = SafeLimitCalc(pDb, pUser["IUSERID"]) if len(aUsers) == 1 else None
    vLabels = label_map(pDb, aCodes)
    aRows = []
    for sCode in aCodes:
        aRows.append({"Period": sCode, "Label": vLabels[sCode],
                      "Debt": out(sum((m.get(sCode, dZERO) for m in vMaps), dZERO)),
                      "Ceiling": out(vCalc.at(sCode)["Ceiling"]) if vCalc and vCalc.vAvg["Count"] else None,
                      "Ending": vEnd.get(sCode, [])})
    return {"Rows": aRows}


def wealth(pDb, aUsers: list, sCur: str, nPeriods: int) -> list:
    """Total & Net per akhir periode (snapshot Close, bukan historis) + titik 'sekarang' (belum di-Close)."""
    from services.overview.overview_service import (
        person_totals,  # hindari import melingkar
    )
    sFrom = prd.add_months(sCur, -nPeriods)
    vSum = {}
    for v in pDb["MYFFAFIN_HISSNAPS"].find({"IUSERID": {"$in": [u["IUSERID"] for u in aUsers]},
                                            "BHISTORIC": {"$ne": "Y"},
                                            "VPERIODCD": {"$gte": sFrom, "$lt": sCur}}):
        r = vSum.setdefault(v["VPERIODCD"], {"Total": dZERO, "Net": dZERO, "n": 0})
        r["Total"] += to_dec(v.get("MTOTAL"))
        r["Net"] += to_dec(v.get("MNET"))
        r["n"] += 1
    aCodes = sorted(c for c, r in vSum.items() if r["n"] == len(aUsers))
    vLabels = label_map(pDb, aCodes)
    aRows = [{"Period": c, "Label": vLabels[c], "Total": out(vSum[c]["Total"]), "Net": out(vSum[c]["Net"]),
              "Running": False} for c in aCodes]
    if aRows:
        aNow = [person_totals(pDb, u) for u in aUsers]
        aRows.append({"Period": sCur, "Label": "Now", "Total": out(sum((p["Total"] for p in aNow), dZERO)),
                      "Net": out(sum((p["Net"] for p in aNow), dZERO)), "Running": True})
    return aRows


def analysis(pDb, pUser: dict, pScope: str, pPeriods: int) -> dict:
    if not prd.get_global_config(pDb).get("DGOLIVE"):
        return {"GoLive": None}
    sCur = prd.current_period(pDb)["VPERIODCD"]
    aUsers = _users(pDb, pUser, pScope)
    nPeriods = max(3, min(nMAX_PERIODS, int(pPeriods or 12)))
    vPace, aCats = pace_and_category(pDb, aUsers, sCur)
    return {"Scope": "kita" if len(aUsers) > 1 else "me", "Period": sCur,
            "IncomeExpense": income_expense(pDb, aUsers, sCur, nPeriods), "Pace": vPace, "Categories": aCats,
            "Debt": debt_ahead(pDb, pUser, aUsers, sCur), "Wealth": wealth(pDb, aUsers, sCur, nPeriods)}
