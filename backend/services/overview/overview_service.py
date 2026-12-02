# =========================
# OVERVIEW (BRD 6.1, Formula B) - ringkasan: Hari ini, Perlu diurus, Uang kita
# Total(u) = saldo dompet CASH + CASHLESS milik u. Uang goal sudah ada DI dompet (goal = label), jadi tidak
#            ditambahkan lagi (revisi Formula B.2 setelah goal disimpan di dompet tabungan).
# Net(u)   = Total(u) − sisa hutang (tagihan cicilan belum lunas + tagihan kartu kredit), Formula C.7
# Perubahan vs periode lalu butuh snapshot Period Closing; sebelum ada snapshot nilainya null.
# =========================
from datetime import timedelta
from decimal import Decimal

from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date
from services.period import period_service as prd
from services.advisor.advisor_service import emergency_fund, money_now
from services.budget.budget_service import expense_cap
from services.closing.closing_auto import banners as closing_banners
from services.goal.goal_service import goal_balances
from services.installment.installment_common import debt_outstanding, outstanding
from services.budget.plan_metrics import average_surplus
from services.split.split_partner import balance_view
from services.transaction.txn_common import partner_of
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


def _snapshot_total(pDb, pUserId: int, pCode: str):
    vSnap = pDb["MYFFAFIN_HISSNAPS"].find_one({"IUSERID": pUserId, "VPERIODCD": pCode, "BHISTORIC": {"$ne": "Y"}})
    return to_dec(vSnap["MTOTAL"]) if vSnap and vSnap.get("MTOTAL") is not None else None


def _today(pDb, pUser: dict, sCur: str) -> dict:
    vP = pDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": sCur})
    dStart, dEnd = wib_date(vP["DSTART"]), wib_date(vP["DEND"])
    nTotal = (dEnd - dStart).days + 1
    nDay = (today_wib() - dStart).days + 1
    c = expense_cap(pDb, pUser["IUSERID"], sCur)
    return {"Period": sCur, "Label": vP["VLABEL"], "Day": nDay, "Days": nTotal, "Cap": out(c["Cap"]),
            "Spent": out(c["RoutineExpense"]), "Remain": out(c["Remain"]), "OverBy": out(c["OverBy"]),
            "DailySafe": out(c["DailySafe"]), "DaysLeft": c["DaysLeft"], "PlanSaved": c["Plan"]["Saved"],
            "SpentPct": float(min(Decimal(999), c["RoutineExpense"] / c["Cap"] * 100)) if c["Cap"] > 0 else None,
            "TimePct": round(nDay / nTotal * 100, 1)}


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
    dRoutine = dZERO
    for u in (pUser, vPartner):
        dAvg = average_surplus(pDb, u["IUSERID"], sCur)["AvgRoutine"]
        if dAvg is None:
            return {"Status": "NO_DATA"}
        dRoutine += dAvg
    aEF = list(pDb["MYFFAFIN_MSTGOALS"].find({"BEMERGENCY": "Y", "VSTATUS": {"$ne": "CANCELLED"}}))
    dBal = sum(goal_balances(pDb, [g["IGOALID"] for g in aEF]).values(), dZERO)
    dTarget = 3 * dRoutine
    return {"Status": "WARNING" if dBal < dTarget else "OK", "Balance": out(dBal), "Target": out(dTarget),
            "Months": out((dBal / dRoutine).quantize(Decimal("0.01"))) if dRoutine > 0 else None,
            "Gap": out(max(dZERO, dTarget - dBal))}


def overview(pDb, pUser: dict) -> dict:
    vG = prd.get_global_config(pDb)
    if not vG.get("DGOLIVE"):
        return {"GoLive": None}
    sCur = prd.current_period(pDb)["VPERIODCD"]
    vPartner = partner_of(pDb, pUser)
    sPrev = prd.add_months(sCur, -1)

    aPeople = [person_totals(pDb, pUser)] + ([person_totals(pDb, vPartner)] if vPartner else [])
    dTotalKita = sum((p["Total"] for p in aPeople), dZERO)
    dNetKita = sum((p["Net"] for p in aPeople), dZERO)
    aPrev = [_snapshot_total(pDb, u["IUSERID"], sPrev) for u in [pUser] + ([vPartner] if vPartner else [])]
    dPrevKita = sum(aPrev, dZERO) if all(x is not None for x in aPrev) else None
    vMine = money_now(pDb, pUser)
    dAvgRoutine = average_surplus(pDb, pUser["IUSERID"], sCur)["AvgRoutine"]
    return {
        "GoLive": wib_date(vG["DGOLIVE"]).isoformat(),
        "Me": _name(pUser), "PartnerName": _name(vPartner) if vPartner else None,
        "Today": _today(pDb, pUser, sCur),
        "Recent": _recent(pDb, pUser["IUSERID"]),
        "Attention": _attention(pDb, pUser, vPartner, sCur),
        "Money": {
            "TotalKita": out(dTotalKita), "NetKita": out(dNetKita),
            "ChangeKita": out(dTotalKita - dPrevKita) if dPrevKita is not None else None,
            "ChangePct": out(((dTotalKita - dPrevKita) / dPrevKita * 100).quantize(Decimal("0.01")))
            if dPrevKita else None,
            "People": [{k: out(v) if k != "Name" else v for k, v in p.items()} for p in aPeople],
            "Mine": {k: out(v) for k, v in vMine.items()},
        },
        # dana darurat ditampilkan dua-duanya: milik saya & berdua (toggle Me/Kita hanya untuk Analysis)
        "Emergency": emergency_fund(pDb, pUser, dAvgRoutine),
        "EmergencyKita": _couple_ef(pDb, pUser, vPartner, sCur) if vPartner else None,
    }

