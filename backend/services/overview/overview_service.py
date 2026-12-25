# =========================
# OVERVIEW (BRD 6.1, Formula B) - ringkasan: Hari ini, Perlu diurus, Uang kita
# Total(u) = saldo dompet CASH + CASHLESS milik u. Uang goal sudah ada DI dompet (goal = label), jadi tidak
#            ditambahkan lagi (revisi Formula B.2 setelah goal disimpan di dompet tabungan).
# Net(u)   = Total(u) − sisa hutang (tagihan cicilan belum lunas + tagihan kartu kredit), Formula C.7
# Perubahan vs periode lalu butuh snapshot Period Closing; sebelum ada snapshot nilainya null.
# =========================
from datetime import date, timedelta
from decimal import Decimal

from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date, wib_end_exclusive
from services.advisor.advisor_service import (
    ef_monthly,
    ef_months,
    emergency_fund,
    money_now,
)
from services.budget.budget_service import expense_cap, income_short
from services.budget.plan_metrics import average_surplus
from services.closing.closing_auto import banners as closing_banners
from services.goal.goal_service import goal_balances
from services.installment.installment_common import debt_outstanding, outstanding
from services.period import period_service as prd
from services.split.split_partner import balance_view
from services.transaction.txn_common import partner_of
from services.wallet.wallet_asof import balances_on, totals_on
from services.wallet.wallet_service import wallet_balances

nDUE_DAYS = 7


def _name(pUser: dict) -> str:
    return pUser.get("VDISPNAME") or pUser["VUSERNAME"]


def person_totals(pDb, pUser: dict) -> dict:
    aW = list(pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUser["IUSERID"], "VSTATUS": "ACTIVE"}))
    vBal = wallet_balances(pDb, aW)
    dTotal = sum((vBal[w["IWALLETID"]] for w in aW if w["VWALLETTYP"] != "CREDIT"), dZERO)
    dCards = sum((-min(dZERO, vBal[w["IWALLETID"]]) for w in aW if w["VWALLETTYP"] == "CREDIT"), dZERO)
    dDebt = debt_outstanding(pDb, pUser["IUSERID"]) + dCards
    return {"Name": _name(pUser), "Total": dTotal, "Debt": dDebt, "Net": dTotal - dDebt}


def _debt_on(pDb, pUserId: int, dDate: date) -> Decimal:
    """Sisa utang per akhir hari dDate (cara yang sama dengan snapshot Period Closing):
    sisa cicilan sekarang + pembayaran SETELAH tanggal itu, ditambah tagihan kartu kredit pada tanggal itu.
    Kontrak dihitung bila sudah dicatat atau sudah mulai sebelum tanggal itu."""
    dEnd = wib_end_exclusive(dDate)
    aC = [c["IINSTLID"] for c in pDb["MYFFAFIN_MSTINSTALLS"].find(
        {"IUSERID": pUserId, "VSTATUS": {"$ne": "CANCELLED"},
         "$or": [{"DCREATED": {"$lt": dEnd}}, {"DSTART": {"$lt": dEnd}}]}, {"IINSTLID": 1})]
    dLeft = dZERO
    if aC:
        aS = list(pDb["MYFFAFIN_TXNSCHEDS"].find({"IINSTLID": {"$in": aC}, "VSTATUS": "ACTIVE"}))
        aIds = [x["ISCHEDID"] for x in aS if x.get("BHISTORIC") != "Y"]
        dLeft = sum((outstanding(x) for x in aS), dZERO)
        for p in pDb["MYFFAFIN_TXNPAYMENTS"].find({"ISCHEDID": {"$in": aIds}, "VSTATUS": "VALID",
                                                    "DPAYDATE": {"$gte": dEnd}}, {"MPAYAMT": 1}):
            dLeft += to_dec(p["MPAYAMT"])
    aCards = list(pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE", "VWALLETTYP": "CREDIT"}))
    vB = balances_on(pDb, aCards, dDate) if aCards else {}
    return dLeft + sum((-min(dZERO, b) for b in vB.values()), dZERO)


def _surplus(pDb, aUsers: list[dict], sCur: str) -> dict:
    """Surplus periode berjalan = pemasukan − belanja sehari-hari − cicilan dibayar (+ kiriman pasangan bersih).
    Setoran ke tabungan BUKAN pengeluaran (uangnya tetap milik kita), jadi termasuk di surplus."""
    dInc = dSpend = dDebt = dPar = dZERO
    for u in aUsers:
        c = expense_cap(pDb, u["IUSERID"], sCur)
        dInc += c["ActualIncome"]
        dPar += c["ActualPartner"]
        dSpend += c["RoutineExpense"]
        dDebt += c["DebtPaid"]
    return {"Amount": out(dInc + dPar - dSpend - dDebt), "Income": out(dInc), "Partner": out(dPar),
            "Spending": out(dSpend), "Installments": out(dDebt)}


def _month_back(dDate: date) -> date:
    """M-1: tanggal yang sama bulan lalu; jika tanggal itu tidak ada (mis. 30/31), hari terakhir bulan lalu."""
    nY, nM = (dDate.year, dDate.month - 1) if dDate.month > 1 else (dDate.year - 1, 12)
    nLast = (date(nY + (nM == 12), nM % 12 + 1, 1) - timedelta(days=1)).day
    return date(nY, nM, min(dDate.day, nLast))


def _changes(vTot: dict, pUserIds: list[int], dNow, dGoLive: date, bShort: bool = True) -> dict:
    """Perubahan total uang dibanding M-1 (angka utama), D-1 & D-7 (info jangka pendek, hanya bila bShort).
    vTot = hasil totals_on (sekali baca untuk semua tanggal & user). Tanggal sebelum go-live tidak dibandingkan."""
    dToday = today_wib()

    def diff(dAt: date) -> dict | None:
        if dAt < dGoLive:
            return None
        dThen = sum((vTot[(u, dAt)] for u in pUserIds), dZERO)
        return {"Date": dAt.isoformat(), "Amount": out(dNow - dThen),
                "Pct": out(((dNow - dThen) / dThen * 100).quantize(Decimal("0.1"))) if dThen > 0 else None}

    vOut = {"M1": diff(_month_back(dToday))}
    if bShort:
        vOut.update({"D1": diff(dToday - timedelta(days=1)), "D7": diff(dToday - timedelta(days=7))})
    return vOut


def _today(pDb, pUser: dict, sCur: str) -> dict:
    vP = prd.period_by_code(pDb, sCur)
    dStart, dEnd = wib_date(vP["DSTART"]), wib_date(vP["DEND"])
    nTotal = (dEnd - dStart).days + 1
    nDay = (today_wib() - dStart).days + 1
    c = expense_cap(pDb, pUser["IUSERID"], sCur)
    return {"Period": sCur, "Label": vP["VLABEL"], "Day": nDay, "Days": nTotal, "Cap": out(c["Cap"]),
            "Spent": out(c["RoutineExpense"]), "Remain": out(c["Remain"]), "OverBy": out(c["OverBy"]),
            "DailySafe": out(c["DailySafe"]), "DaysLeft": c["DaysLeft"], "PlanSaved": c["Plan"]["Saved"],
            "SpentPct": float(min(Decimal(999), c["RoutineExpense"] / c["Cap"] * 100)) if c["Cap"] > 0 else None,
            "TimePct": round(nDay / nTotal * 100, 1), "IncomeShort": income_short(c)}


def _recent(pDb, pUserId: int) -> list:
    vCats = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    vW = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUserId})}
    aOut = []
    for v in pDb["MYFFAFIN_TXNTRANS"].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE",
                                           "VTRANSTYPE": {"$in": ["INCOME", "EXPENSE"]}}).sort(
            [("DTRANSDT", -1), ("ITRANSID", -1)]).limit(5):
        aOut.append({"TransId": v["ITRANSID"], "Date": wib_date(v["DTRANSDT"]).isoformat(), "Type": v["VTRANSTYPE"],
                     "Category": vCats.get(v.get("ICATID")), "Wallet": vW.get(v.get("IWALLETID")),
                     "Amount": out(v["MAMOUNT"]), "Source": v.get("VSOURCE")})
    return aOut


def _attention(pDb, pUser: dict, vPartner: dict | None, sCur: str) -> dict:
    iMe = pUser["IUSERID"]
    aIds = [iMe] + ([vPartner["IUSERID"]] if vPartner else [])
    dToday = today_wib()
    aBills = [v for v in pDb["MYFFAFIN_TXNSCHEDS"].find({"IUSERID": {"$in": aIds}, "VSTATUS": "ACTIVE",
                                                         "VPAYSTAT": {"$ne": "PAID"}, "BHISTORIC": {"$ne": "Y"}})
              if wib_date(v["DDUEDATE"]) <= dToday + timedelta(days=nDUE_DAYS)]
    vC = {c["IINSTLID"]: c for c in pDb["MYFFAFIN_MSTINSTALLS"].find({"IINSTLID": {"$in": [b["IINSTLID"] for b in aBills]}})}
    vNames = {iMe: _name(pUser), **({vPartner["IUSERID"]: _name(vPartner)} if vPartner else {})}
    aDue = sorted(({
        "ScheduleId": b["ISCHEDID"], "Provider": vC.get(b["IINSTLID"], {}).get("VPROVIDER"), "Seq": b["ISEQNO"],
        "Tenor": vC.get(b["IINSTLID"], {}).get("ITENOR"), "Due": wib_date(b["DDUEDATE"]).isoformat(),
        "Overdue": wib_date(b["DDUEDATE"]) < dToday, "Amount": out(outstanding(b)), "Owner": vNames.get(b["IUSERID"]),
        "Mine": b["IUSERID"] == iMe, "Period": b["VPERIODCD"]} for b in aBills), key=lambda r: r["Due"])
    nRecur = pDb["MYFFAFIN_TXNRECURS"].count_documents({"IUSERID": iMe, "VSTATUS": "PENDING", "VPERIODCD": {"$lte": sCur}})
    nSplit = pDb["MYFFAFIN_TXNSPLITS"].count_documents({"IPARTNERID": iMe, "VSTATUS": "ACTIVE", "VPAYMODE": "EACH",
                                                        "VPRTSTAT": "PENDING"})
    nConfirmBills = pDb["MYFFAFIN_TXNSCHEDS"].count_documents({"IUSERID": iMe, "VSTATUS": "ACTIVE", "VPERIODCD": sCur,
                                                               "VMODE": "ADJUSTMENT", "VCONFSTAT": {"$ne": "CONFIRMED"},
                                                               "BHISTORIC": {"$ne": "Y"}})
    return {"Bills": aDue, "Recurring": nRecur, "SplitInbox": nSplit, "BillsToConfirm": nConfirmBills,
            "Split": balance_view(pDb, pUser), "Closing": closing_banners(pDb)}


def _couple_ef(pDb, pUser: dict, vPartner: dict, sCur: str) -> dict:
    nMonths = ef_months(pDb)
    dMonthly = dZERO  # pengeluaran wajib berdua per bulan (belanja rutin + cicilan)
    for u in (pUser, vPartner):
        dOne = ef_monthly(pDb, u["IUSERID"], average_surplus(pDb, u["IUSERID"], sCur)["AvgRoutine"])
        if dOne is None:
            return {"Status": "NO_DATA", "TargetMonths": nMonths}
        dMonthly += dOne
    aEF = list(pDb["MYFFAFIN_MSTGOALS"].find({"BEMERGENCY": "Y", "VSTATUS": {"$ne": "CANCELLED"}}))
    dBal = sum(goal_balances(pDb, [g["IGOALID"] for g in aEF]).values(), dZERO)
    dTarget = (nMonths * dMonthly).quantize(Decimal(1))
    return {"Status": "WARNING" if dBal < dTarget else "OK", "Balance": out(dBal), "Target": out(dTarget),
            "Months": out((dBal / dMonthly).quantize(Decimal("0.01"))) if dMonthly > 0 else None,
            "Gap": out(max(dZERO, dTarget - dBal)), "TargetMonths": nMonths, "Monthly": out(dMonthly),
            "HasGoal": bool(aEF)}


def overview(pDb, pUser: dict) -> dict:
    vG = prd.get_global_config(pDb)
    if not vG.get("DGOLIVE"):
        return {"GoLive": None}
    sCur = prd.current_period(pDb)["VPERIODCD"]
    vPartner = partner_of(pDb, pUser)

    aPeople = [person_totals(pDb, pUser)] + ([person_totals(pDb, vPartner)] if vPartner else [])
    dTotalKita = sum((p["Total"] for p in aPeople), dZERO)
    dNetKita = sum((p["Net"] for p in aPeople), dZERO)
    dGoLive = wib_date(vG["DGOLIVE"])
    aUsers = [pUser] + ([vPartner] if vPartner else [])
    aIds = [u["IUSERID"] for u in aUsers]
    dToday = today_wib()
    vTot = totals_on(pDb, aIds, [_month_back(dToday), dToday - timedelta(days=1), dToday - timedelta(days=7)])
    vChange = _changes(vTot, aIds, dTotalKita, dGoLive)
    for p, u in zip(aPeople, aUsers):  # per orang: hanya M-1 agar kartu tidak penuh angka
        p["Change"] = _changes(vTot, [u["IUSERID"]], p["Total"], dGoLive, False)["M1"]
    # Kekayaan bersih M-1: dibandingkan di tanggal yang sama bulan lalu (setelah go-live saja)
    dM1 = _month_back(dToday)
    vNetChange = None
    if dM1 >= dGoLive:
        dNetThen = sum((vTot[(i, dM1)] - _debt_on(pDb, i, dM1) for i in aIds), dZERO)
        vNetChange = {"Date": dM1.isoformat(), "Amount": out(dNetKita - dNetThen)}
    vMine = money_now(pDb, pUser)
    dAvgRoutine = average_surplus(pDb, pUser["IUSERID"], sCur)["AvgRoutine"]
    return {
        "GoLive": wib_date(vG["DGOLIVE"]).isoformat(),
        "Me": _name(pUser), "PartnerName": _name(vPartner) if vPartner else None,
        "Today": _today(pDb, pUser, sCur),
        "Recent": _recent(pDb, pUser["IUSERID"]),
        "Attention": _attention(pDb, pUser, vPartner, sCur),
        "Money": {
            "TotalKita": out(dTotalKita), "NetKita": out(dNetKita), "NetChange": vNetChange,
            "DebtKita": out(sum((p["Debt"] for p in aPeople), dZERO)),
            "Surplus": _surplus(pDb, aUsers, sCur),
            "Change": vChange,
            "People": [{k: out(v) if k not in ("Name", "Change") else v for k, v in p.items()} for p in aPeople],
            "Mine": {k: out(v) for k, v in vMine.items()},
        },
        # dana darurat ditampilkan dua-duanya: milik saya & berdua (toggle Me/Kita hanya untuk Analysis)
        "Emergency": emergency_fund(pDb, pUser, dAvgRoutine),
        "EmergencyKita": _couple_ef(pDb, pUser, vPartner, sCur) if vPartner else None,
    }

