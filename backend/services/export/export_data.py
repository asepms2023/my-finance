# =========================
# EXPORT EXCEL (BRD 6.9) - mengumpulkan isi laporan satu periode untuk berdua
# Sheet: Summary, Transactions, Transfers, Installments, Savings Goals, Plan vs Actual
# - Periode OPEN = DRAFT (angka bisa masih berubah); CLOSED/LOCKED = angka dari snapshot Period Closing
# - Hanya data ACTIVE / VALID (yang di-void tidak ikut)
# =========================
from core.money import dZERO, to_dec
from core.timeutil import wib_date
from services.budget.budget_service import expense_cap
from services.budget.plan_metrics import go_live_code, routine_by_category
from services.closing import closing_snapshot as snap
from services.goal.goal_service import goal_balances, share_of
from services.installment.installment_common import conf_amount, outstanding
from services.period import period_service as prd
from services.transaction.txn_common import TxnError

vSOURCE = {
    "MANUAL": "Manual",
    "TRFFEE": "Transfer fee",
    "RECUR": "Recurring",
    "SPLIT": "Split bill",
    "GOALSPEND": "From savings",
    "INSTALLMENT": "Installment",
    "INSTALLPAY": "Installment (paid early)",
}
vTYPE = {"INCOME": "Income", "EXPENSE": "Expense", "ADVANCE": "Paid for partner"}
vTRF = {"SELF": "Between own wallets", "PARTNER": "To partner", "SETTLE": "Split bill payback"}


def _users(pDb) -> list[dict]:
    return list(pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}).sort("IUSERID", 1))


def _name(pUser: dict) -> str:
    return pUser.get("VDISPNAME") or pUser["VUSERNAME"]


def summary(pDb, pPeriod: dict, pUsers: list[dict]) -> list[dict]:
    """Per user + Kita: snapshot Close bila ada, kalau tidak dihitung sekarang (DRAFT)."""
    sCode = pPeriod["VPERIODCD"]
    vSaved = {d["IUSERID"]: d for d in pDb[snap.sCOL_SNAPS].find({"VPERIODCD": sCode, "BHISTORIC": {"$ne": "Y"}})}
    aIds = [u["IUSERID"] for u in pUsers]
    vDocs = vSaved if 0 in vSaved else {d["IUSERID"]: d for d in snap.build(pDb, pPeriod, aIds)}
    vNames = {u["IUSERID"]: _name(u) for u in pUsers}
    return [
        {"Name": vNames.get(i, "Kita") if i else "Kita", **{k: to_dec(vDocs[i].get(k)) for k in snap.aFIELDS},
         "HasSaveIn": vDocs[i].get("MSAVEIN") is not None}
        for i in aIds + [0]
        if i in vDocs
    ]


def transactions(pDb, pCode: str, pUsers: list[dict]) -> list[dict]:
    vU = {u["IUSERID"]: _name(u) for u in pUsers}
    vC = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    vW = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb["MYFFAFIN_MSTWALLETS"].find()}
    vG = {g["IGOALID"]: g["VGOALNM"] for g in pDb["MYFFAFIN_MSTGOALS"].find({}, {"IGOALID": 1, "VGOALNM": 1})}
    vSplitGoal = {s["ISPLITID"]: s.get("IGOALID") for s in pDb["MYFFAFIN_TXNSPLITS"].find(
        {"VPERIODCD": pCode, "IGITEMID": {"$ne": None}}, {"ISPLITID": 1, "IGOALID": 1})}
    aOut = []
    for v in (
        pDb["MYFFAFIN_TXNTRANS"]
        .find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE"})
        .sort([("DTRANSDT", 1), ("ITRANSID", 1)])
    ):
        bIn = v["VTRANSTYPE"] == "INCOME"
        aOut.append(
            {
                "Date": wib_date(v["DTRANSDT"]),
                "Owner": vU.get(v["IUSERID"], "?"),
                "Type": vTYPE.get(v["VTRANSTYPE"], v["VTRANSTYPE"]),
                "Category": vC.get(v.get("ICATID"), ""),
                "Wallet": vW.get(v.get("IWALLETID"), "(no wallet)"),
                "Source": vSOURCE.get(v.get("VSOURCE"), v.get("VSOURCE")),
                "In": to_dec(v["MAMOUNT"]) if bIn else None,
                "Out": None if bIn else to_dec(v["MAMOUNT"]),
                "OneOff": "Yes" if v.get("BONEOFF") == "Y" else "",
                # bayar item goal: tidak dihitung ke Expense Cap (progres goal)
                "ForGoal": vG.get(v.get("IGOALID") if v.get("IGITEMID") else vSplitGoal.get(v.get("ISPLITID")), "")
                if (v.get("IGITEMID") or v.get("ISPLITID") in vSplitGoal) and v["VTRANSTYPE"] == "EXPENSE" else "",
                "Note": v.get("VNOTE") or "",
            }
        )
    return aOut


def transfers(pDb, pCode: str, pUsers: list[dict]) -> list[dict]:
    vU = {u["IUSERID"]: _name(u) for u in pUsers}
    vW = {w["IWALLETID"]: w for w in pDb["MYFFAFIN_MSTWALLETS"].find()}
    aOut = []
    for v in (
        pDb["MYFFAFIN_TXNTRANSFRS"].find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE"}).sort([("DTRFDT", 1), ("ITRFID", 1)])
    ):
        vF, vT = vW.get(v["IFROMWLT"], {}), vW.get(v["ITOWLT"], {})
        aOut.append(
            {
                "Date": wib_date(v["DTRFDT"]),
                "Type": vTRF.get(v["VTRFTYPE"], v["VTRFTYPE"]),
                "From": f"{vU.get(vF.get('IUSERID'), '?')} · {vF.get('VWALLETNM', '?')}",
                "To": f"{vU.get(vT.get('IUSERID'), '?')} · {vT.get('VWALLETNM', '?')}",
                "Amount": to_dec(v["MAMOUNT"]),
                "Fee": to_dec(v.get("MFEE")),
                "Note": v.get("VNOTE") or "",
            }
        )
    return aOut


def installments(pDb, pCode: str, pUsers: list[dict]) -> tuple[list[dict], list[dict]]:
    """(tagihan yang jatuh tempo di periode ini, pembayaran yang dilakukan di periode ini)."""
    vU = {u["IUSERID"]: _name(u) for u in pUsers}
    vC = {c["IINSTLID"]: c for c in pDb["MYFFAFIN_MSTINSTALLS"].find()}
    vW = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb["MYFFAFIN_MSTWALLETS"].find()}
    aBills = []
    for s in pDb["MYFFAFIN_TXNSCHEDS"].find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE"}).sort("DDUEDATE", 1):
        c = vC.get(s["IINSTLID"], {})
        aBills.append(
            {
                "Due": wib_date(s["DDUEDATE"]),
                "Owner": vU.get(s["IUSERID"], "?"),
                "Installment": f"{c.get('VPROVIDER', '?')} {s['ISEQNO']}/{c.get('ITENOR', '?')}",
                "Card": vW.get(c.get("ICARDWID"), "") if c.get("VLIABTYPE") == "CREDITCARD" else "",
                "Amount": conf_amount(s),
                "Confirmed": "Yes" if s.get("VCONFSTAT") == "CONFIRMED" else "No",
                "Paid": to_dec(s.get("MPAIDAMT")),
                "Left": outstanding(s),
                "Status": {"PAID": "Paid", "PARTIAL": "Partly paid"}.get(s.get("VPAYSTAT"), "Unpaid"),
            }
        )
    vS = {s["ISCHEDID"]: s for s in pDb["MYFFAFIN_TXNSCHEDS"].find()}
    aPays = []
    for p in pDb["MYFFAFIN_TXNPAYMENTS"].find({"VPERIODCD": pCode, "VSTATUS": "VALID"}).sort("DPAYDATE", 1):
        s = vS.get(p["ISCHEDID"], {})
        c = vC.get(s.get("IINSTLID"), {})
        aPays.append(
            {
                "Date": wib_date(p["DPAYDATE"]),
                "Owner": vU.get(p["IUSERID"], "?"),
                "Installment": f"{c.get('VPROVIDER', '?')} {s.get('ISEQNO', '?')}/{c.get('ITENOR', '?')}",
                "Wallet": vW.get(p["IWALLETID"], "?"),
                "Amount": to_dec(p["MPAYAMT"]),
                "Note": p.get("VNOTE") or "",
            }
        )
    return aBills, aPays


def goals(pDb, pCode: str, pUsers: list[dict]) -> tuple[list[dict], list[dict]]:
    """(daftar goal + saldo per akhir periode, setoran/penarikan di periode ini)."""
    vU = {u["IUSERID"]: _name(u) for u in pUsers}
    vW = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb["MYFFAFIN_MSTWALLETS"].find()}
    aG = list(pDb["MYFFAFIN_MSTGOALS"].find({"VSTATUS": {"$ne": "CANCELLED"}}).sort("IGOALID", 1))
    vBalNow = goal_balances(pDb, [g["IGOALID"] for g in aG])
    vAfter = {}  # gerakan setelah periode ini -> dikurangkan agar saldo = per akhir periode
    for x in pDb["MYFFAFIN_TXNGOALTRXS"].find({"VSTATUS": "ACTIVE", "VPERIODCD": {"$gt": pCode}}):
        vAfter[x["IGOALID"]] = vAfter.get(x["IGOALID"], dZERO) + to_dec(x["MAMOUNT"]) * (
            1 if x["VDIRECTION"] == "IN" else -1
        )
    aGoals = []
    for g in aG:
        dBal = vBalNow.get(g["IGOALID"], dZERO) - vAfter.get(g["IGOALID"], dZERO)
        sShares = (
            ("Personal · " + vU.get(g["IOWNERID"], "?"))
            if g["VSCOPE"] == "PERSONAL"
            else "Joint · "
            + " / ".join(f"{vU.get(u['IUSERID'], '?')} {share_of(g, u['IUSERID']) * 100:.0f}%" for u in pUsers)
        )
        aGoals.append(
            {
                "Goal": g["VGOALNM"],
                "Scope": sShares,
                "Target": to_dec(g["MTARGET"]),
                "Saved": dBal,
                "Progress": float(dBal / to_dec(g["MTARGET"])) if to_dec(g["MTARGET"]) > 0 else None,
                "Deadline": g.get("VDEADPRD") or "",
                "Repeats": f"every {g['IREPEATM']} months" if g.get("IREPEATM") else "",
                "Emergency fund": "Yes" if g.get("BEMERGENCY") == "Y" else "",
                "Status": g["VSTATUS"].title(),
            }
        )
    vName = {g["IGOALID"]: g["VGOALNM"] for g in aG}
    aMoves = []
    for x in (
        pDb["MYFFAFIN_TXNGOALTRXS"]
        .find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE", "BHISTORIC": {"$ne": "Y"}})
        .sort("DTRXDATE", 1)
    ):
        bIn = x["VDIRECTION"] == "IN"
        aMoves.append(
            {
                "Date": wib_date(x["DTRXDATE"]),
                "Goal": vName.get(x["IGOALID"], "?"),
                "By": vU.get(x["IUSERID"], "?"),
                "Action": "Deposit"
                if bIn
                else {"MOVE": "Withdraw (moved)", "SPENT": "Withdraw (spent)", "KEEP": "Released (kept)"}.get(
                    x.get("VOUTMODE"), "Withdraw"
                ),
                "Kept in": vW.get(x.get("IHOLDWLT"), ""),
                "In": to_dec(x["MAMOUNT"]) if bIn else None,
                "Out": None if bIn else to_dec(x["MAMOUNT"]),
                "Note": x.get("VNOTE") or "",
            }
        )
    return aGoals, aMoves


def plan_actual(pDb, pCode: str, pUsers: list[dict]) -> tuple[list[dict], list[dict]]:
    """(rencana vs realisasi per user, budget kategori vs belanja per user)."""
    aPlan, aCats = [], []
    vCatNames = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find({"VCATTYPE": "EXPENSE"})}
    for u in pUsers:
        c = expense_cap(pDb, u["IUSERID"], pCode)
        p = c["Plan"]
        sWho = _name(u)
        aPlan += [
            {"Person": sWho, "Item": "Income", "Plan": p["ExpectedIncome"], "Actual": c["ActualIncome"]},
            {
                "Person": sWho,
                "Item": "Sent to / received from partner",
                "Plan": p["PlannedPartner"],
                "Actual": c["ActualPartner"],
            },
            {"Person": sWho, "Item": "Installments paid", "Plan": c["DebtPlan"], "Actual": c.get("DebtPaid")},
            {"Person": sWho, "Item": "Put into savings", "Plan": p["SaveTarget"], "Actual": c["Deposited"]},
            {"Person": sWho, "Item": "Used from savings (planned)", "Plan": None, "Actual": c["UsedPlanned"]},
            {"Person": sWho, "Item": "Everyday spending vs limit", "Plan": c["Cap"], "Actual": c["RoutineExpense"]},
        ]
        vSpent = routine_by_category(pDb, u["IUSERID"], pCode)
        vBud = p.get("Budgets") or {}
        for iCat in sorted(set(vSpent) | set(vBud), key=lambda i: vCatNames.get(i, "")):
            aCats.append(
                {
                    "Person": sWho,
                    "Category": vCatNames.get(iCat, "Other"),
                    "Budget": vBud.get(iCat),
                    "Spent": vSpent.get(iCat, dZERO),
                }
            )
    return aPlan, aCats


def collect(pDb, pCode: str) -> dict:
    vP = pDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": pCode})
    sGo = go_live_code(pDb)
    if not vP or not sGo or pCode < sGo:
        raise TxnError(404, "Choose a period from the start date onwards")
    if pCode > prd.current_period(pDb)["VPERIODCD"]:
        raise TxnError(422, "This period has not started yet")
    aUsers = _users(pDb)
    sStatus = "LOCKED" if pCode < prd.oldest_open_code(pDb) else vP["VSTATUS"]
    aBills, aPays = installments(pDb, pCode, aUsers)
    aGoals, aMoves = goals(pDb, pCode, aUsers)
    aPlan, aCats = plan_actual(pDb, pCode, aUsers)
    return {
        "Code": pCode,
        "Label": vP["VLABEL"],
        "Start": wib_date(vP["DSTART"]),
        "End": wib_date(vP["DEND"]),
        "Status": sStatus,
        "Draft": sStatus == "OPEN",
        "Summary": summary(pDb, vP, aUsers),
        "Transactions": transactions(pDb, pCode, aUsers),
        "Transfers": transfers(pDb, pCode, aUsers),
        "Bills": aBills,
        "Payments": aPays,
        "Goals": aGoals,
        "GoalMoves": aMoves,
        "Plan": aPlan,
        "Categories": aCats,
    }
