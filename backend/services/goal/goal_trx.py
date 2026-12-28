# =========================
# SAVINGS GOALS - daftar, ringkasan, riwayat (setor / tarik / void ada di goal_move.py)
# Uang goal disimpan di dompet tabungan; "reserved" = bagian dompet yang diberi label goal.
# =========================

from core.money import dZERO, out, to_dec
from core.timeutil import wib_date
from services.period import period_service as prd
from services.goal.goal_service import goal_view, sCOL_G, sCOL_X, share_of
from services.installment.installment_common import outstanding, sCOL_S
from services.recurring.recurring_item import sCOL_I as sCOL_RI
from services.recurring.recurring_template import sCOL_R
from services.transaction.txn_common import TxnError, partner_of
from services.wallet.wallet_service import wallet_balances
from core.par import run_all

sCOL_W = "MYFFAFIN_MSTWALLETS"


# =========================
# KEWAJIBAN PERIODE INI (untuk saran setoran)
# Kas = semua dompet non-kredit milik user. Kewajiban = tagihan cicilan belum lunas s.d. periode ini
# + recurring EXPENSE (dari dompet non-kredit) / TRANSFER ke pasangan yang masih PENDING.
# Recurring INCOME yang belum masuk tidak dihitung (konservatif).
# =========================
def cash_outlook(pDb, pUser: dict, pPeriod: str, pWallets: list, pBalances: dict, pReserved: dict) -> dict:
    dCash = sum((max(dZERO, pBalances[w["IWALLETID"]]) for w in pWallets), dZERO)
    dRes = sum((pReserved[w["IWALLETID"]] for w in pWallets), dZERO)
    dBills = sum((outstanding(v) for v in pDb[sCOL_S].find({
        "IUSERID": pUser["IUSERID"], "VPERIODCD": {"$lte": pPeriod}, "VSTATUS": "ACTIVE",
        "VPAYSTAT": {"$ne": "PAID"}, "BHISTORIC": {"$ne": "Y"}})), dZERO)
    vCash = {w["IWALLETID"] for w in pWallets}
    vTpl = {v["IRECURID"]: v for v in pDb[sCOL_R].find({"IUSERID": pUser["IUSERID"]})}
    dRecur = dZERO
    for v in pDb[sCOL_RI].find({"IUSERID": pUser["IUSERID"], "VPERIODCD": pPeriod, "VSTATUS": "PENDING"}):
        vR = vTpl.get(v["IRECURID"])
        if not vR or vR["IWALLETID"] not in vCash:
            continue
        if vR["VTRANSTYPE"] == "EXPENSE" or (vR["VTRANSTYPE"] == "TRANSFER" and vR.get("VTRFTYPE") == "PARTNER"):
            dRecur += to_dec(v["MPLANAMT"])
    return {"TotalCash": out(dCash), "Reserved": out(dRes), "UnpaidBills": out(dBills),
            "PendingRecurring": out(dRecur), "FreeToSave": out(max(dZERO, dCash - dRes - dBills - dRecur))}


# =========================
# DAFTAR GOAL & RINGKASAN
# =========================
def _essential_names(pDb) -> list:
    from services.settings.category_service import essential_ids
    aIds = essential_ids(pDb)
    return [c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find({"ICATID": {"$in": list(aIds)}}).sort("VCATNM", 1)]


def _ef_suggest(pDb, pUser: dict, vPartner: dict | None, sCur: str) -> dict:
    """Saran target goal Dana Darurat: N bulan × (rata-rata belanja rutin + cicilan) - milik saya & berdua."""
    from services.advisor.advisor_service import ef_monthly, ef_months  # hindari import melingkar

    nMonths = ef_months(pDb)

    def monthly(u):
        return ef_monthly(pDb, u["IUSERID"])  # dasar: kebutuhan pokok + cicilan (ef_basis), tanpa rata-rata surplus

    def rup(d):
        return d.quantize(to_dec("1")) if d is not None else None

    dMe = rup(monthly(pUser))
    dPartner = rup(monthly(vPartner)) if vPartner else None
    dKita = dMe + dPartner if dMe is not None and dPartner is not None else None

    def parts(u):
        # Rincian agar angka saran bisa diperiksa: kebutuhan pokok per periode + cicilan 3 periode
        from services.advisor.advisor_service import ef_basis
        vB = ef_basis(pDb, u["IUSERID"])
        if not vB:
            return {"Name": u.get("VDISPNAME") or u["VUSERNAME"], "Essential": None}
        return {"Name": u.get("VDISPNAME") or u["VUSERNAME"], "Essential": out(vB["Essential"]),
                "Periods": [{"Period": x["Period"], "Amount": out(x["Amount"])} for x in vB["Periods"]],
                "Debt": [{"Period": x["Period"], "Amount": out(x["Amount"])} for x in vB["Debt"]],
                "DebtAvg": out(vB["DebtAvg"]), "Monthly": out(vB["Monthly"])}

    return {"Months": nMonths,
            "PartsMine": parts(pUser),
            "PartsPartner": parts(vPartner) if vPartner else None,
            "Categories": _essential_names(pDb),
            "MonthlyMine": out(dMe) if dMe is not None else None,
            "TargetMine": out((nMonths * dMe).quantize(to_dec("1"))) if dMe is not None else None,
            "MonthlyKita": out(dKita) if dKita is not None else None,
            "TargetKita": out((nMonths * dKita).quantize(to_dec("1"))) if dKita is not None else None}


def list_goals(pDb, pUser: dict, pIncludeClosed: bool) -> dict:
    """Semua angka goal dihitung dari SATU kali baca entri goal (sebelumnya 5 query terpisah)."""
    iMe = pUser["IUSERID"]
    from services.goal.goal_cycle import roll_repeating  # noqa: PLC0415
    roll_repeating(pDb)
    # bacaan awal yang saling lepas dijalankan bersamaan (core/par.py)
    vR0 = run_all(pDb, {
        "users": lambda: list(pDb["MYFFAFIN_MSTUSERS"].find({}, {"IUSERID": 1, "VDISPNAME": 1, "VUSERNAME": 1, "BACTIVE": 1})),
        "cur": lambda: prd.current_period(pDb)["VPERIODCD"],
        "wall": lambda: list(pDb[sCOL_W].find()),
        "x": lambda: list(pDb[sCOL_X].find({"VSTATUS": "ACTIVE"}, {"IGOALID": 1, "IUSERID": 1, "IHOLDWLT": 1, "VDIRECTION": 1,
                                                                  "MAMOUNT": 1, "VPERIODCD": 1, "BHISTORIC": 1})),
    })
    aUsers = vR0["users"]
    vNames = {v["IUSERID"]: v.get("VDISPNAME") or v["VUSERNAME"] for v in aUsers}
    vPartner = next((v for v in aUsers if v["IUSERID"] != iMe and v.get("BACTIVE") == "Y"), None)
    aUserIds = [iMe] + ([vPartner["IUSERID"]] if vPartner else [])
    # goal yang dibatalkan > 30 hari & punya riwayat uang diarsipkan (goal_cleanup): tidak tampil di daftar
    vFilter = {"$or": [{"VSCOPE": "JOINT"}, {"IOWNERID": {"$in": aUserIds}}], "BARCHIVED": {"$ne": "Y"}}
    if not pIncludeClosed:
        vFilter["VSTATUS"] = {"$ne": "CANCELLED"}
    aGoals = list(pDb[sCOL_G].find(vFilter).sort([("VSTATUS", 1), ("DCREATED", 1)]))
    sCur = vR0["cur"]
    aWAll = vR0["wall"]
    vWAll = {v["IWALLETID"]: v for v in aWAll}
    aW = [w for w in aWAll if w["IUSERID"] == iMe and w["VSTATUS"] == "ACTIVE" and w["VWALLETTYP"] != "CREDIT"]
    vMyW = {w["IWALLETID"] for w in aW}

    vBal = {g["IGOALID"]: dZERO for g in aGoals}
    vHold, vNet, vMine, vRes = {}, {}, {}, {i: dZERO for i in vMyW}
    dSaved = dZERO
    for x in vR0["x"]:
        iG, iW = x["IGOALID"], x.get("IHOLDWLT")
        dSigned = to_dec(x["MAMOUNT"]) * (1 if x["VDIRECTION"] == "IN" else -1)
        bThis = x.get("VPERIODCD") == sCur and x.get("BHISTORIC") != "Y"
        if iW in vRes:
            vRes[iW] += dSigned  # uang goal (semua goal) yang disimpan di dompet saya
        if bThis and x["IUSERID"] == iMe:
            dSaved += dSigned
        if iG not in vBal:
            continue
        vBal[iG] += dSigned
        if iW is not None:
            vHold[(iG, iW)] = vHold.get((iG, iW), dZERO) + dSigned
        if bThis:
            vNet[iG] = vNet.get(iG, dZERO) + dSigned
            if x["IUSERID"] == iMe:
                vMine[iG] = vMine.get(iG, dZERO) + dSigned

    def holdings(pGoalId: int) -> list:
        aOut = []
        for (iG, iW), dAmt in sorted(vHold.items()):
            if iG == pGoalId and dAmt != 0 and iW in vWAll:
                aOut.append({"WalletId": iW, "Wallet": vWAll[iW]["VWALLETNM"], "Owner": vNames.get(vWAll[iW]["IUSERID"]),
                             "Mine": vWAll[iW]["IUSERID"] == iMe, "Amount": out(dAmt)})
        return aOut

    from services.goal.goal_items import item_budget_totals
    from services.goal.goal_progress import direct_of, item_state

    def _outlook():
        vWB0 = wallet_balances(pDb, aW)
        return vWB0, cash_outlook(pDb, pUser, sCur, aW, vWB0, vRes)
    vR1 = run_all(pDb, {
        "tot": lambda: item_budget_totals(pDb, [g["IGOALID"] for g in aGoals]),
        "st": lambda: item_state(pDb, aGoals, sCur),
        "ef": lambda: _ef_suggest(pDb, pUser, vPartner, sCur),
        "outlook": _outlook,
        "cats": lambda: list(pDb["MYFFAFIN_MSTCATEGRS"].find({"BACTIVE": "Y", "VCATTYPE": "EXPENSE"}).sort("VCATNM", 1)),
        "cfg": lambda: prd.get_global_config(pDb),
    })
    vItemTot, vSt = vR1["tot"], vR1["st"]
    for g in aGoals:
        if g["IGOALID"] in vItemTot:
            g["_TARGET"] = vItemTot[g["IGOALID"]]
            g["_ST"] = vSt.get(g["IGOALID"])
    # pembayaran item dari uang bulanan saya periode ini = sudah "disetor" untuk goal itu
    vDirect = {g["IGOALID"]: direct_of(g.get("_ST"), iMe) for g in aGoals}
    dSaved += sum(vDirect.values(), dZERO)
    for g in aGoals:
        g["_DIRECT"] = vDirect[g["IGOALID"]]
    aViews = [goal_view(g, vBal[g["IGOALID"]], pUser, sCur, vNames, vNet.get(g["IGOALID"], dZERO),
                        vMine.get(g["IGOALID"], dZERO) + vDirect[g["IGOALID"]], holdings(g["IGOALID"])) for g in aGoals]

    # Ringkasan untuk user ini
    dMinSave = sum((to_dec(v["MyNeedPerMonth"]) for v, g in zip(aViews, aGoals)
                    if g["VSTATUS"] == "ACTIVE" and v["MyNeedPerMonth"] is not None), dZERO)
    dMyGoals = sum((vBal[g["IGOALID"]] for g in aGoals if g["VSCOPE"] == "PERSONAL" and g["IOWNERID"] == iMe), dZERO)
    dJoint = sum((vBal[g["IGOALID"]] for g in aGoals if g["VSCOPE"] == "JOINT"), dZERO)
    dEF = sum((vBal[g["IGOALID"]] * share_of(g, iMe) for g in aGoals if g.get("BEMERGENCY") == "Y"), dZERO)

    vWB, vOutlook = vR1["outlook"]
    vG = vR1["cfg"]
    return {
        "Goals": aViews,
        "Summary": {"MinSavePerMonth": out(dMinSave), "SavedThisPeriod": out(dSaved), "MyGoals": out(dMyGoals),
                    "JointGoals": out(dJoint), "MyEmergencyFund": out(dEF.quantize(to_dec("0.01")))},
        "EmergencySuggest": vR1["ef"],
        "Period": sCur,
        "PartnerName": vNames.get(vPartner["IUSERID"]) if vPartner else None,
        "Outlook": vOutlook,
        "Wallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Balance": out(vWB[v["IWALLETID"]]),
                     "Reserved": out(vRes[v["IWALLETID"]]), "Free": out(vWB[v["IWALLETID"]] - vRes[v["IWALLETID"]])}
                    for v in aW],
        "Categories": [{"CategoryId": c["ICATID"], "Name": c["VCATNM"]} for c in
                       vR1["cats"]],
        "SetupDone": vG.get("BSETUPDONE") == "Y", "GoLive": wib_date(vG["DGOLIVE"]).isoformat()
        if vG.get("DGOLIVE") else None,
    }


def goal_history(pDb, pUser: dict, pGoalId: int) -> dict:
    vGoal = pDb[sCOL_G].find_one({"IGOALID": pGoalId})
    vPartner = partner_of(pDb, pUser)
    aAllowed = [pUser["IUSERID"]] + ([vPartner["IUSERID"]] if vPartner else [])
    if not vGoal or (vGoal["VSCOPE"] == "PERSONAL" and vGoal["IOWNERID"] not in aAllowed):
        raise TxnError(404, "Goal not found")
    vNames = {v["IUSERID"]: v.get("VDISPNAME") or v["VUSERNAME"] for v in pDb["MYFFAFIN_MSTUSERS"].find()}
    vWallets = {v["IWALLETID"]: v["VWALLETNM"] for v in pDb[sCOL_W].find()}
    vG = prd.get_global_config(pDb)
    vCats = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    aXs = list(pDb[sCOL_X].find({"IGOALID": pGoalId}))
    vSpent = {t["ITRANSID"]: t["ICATID"] for t in pDb["MYFFAFIN_TXNTRANS"].find(
        {"ITRANSID": {"$in": [x["ITRANSID"] for x in aXs if x.get("ITRANSID")]}})}
    aOut = []
    for x in pDb[sCOL_X].find({"IGOALID": pGoalId}).sort([("DTRXDATE", -1), ("IGLTRXID", -1)]):
        bHist = x.get("BHISTORIC") == "Y"
        aOut.append({
            "TrxId": x["IGLTRXID"], "Date": wib_date(x["DTRXDATE"]).isoformat(), "Direction": x["VDIRECTION"],
            "Amount": out(x["MAMOUNT"]), "By": vNames.get(x["IUSERID"]),
            "Wallet": vWallets.get(x.get("IWALLETID")) if x.get("IWALLETID") else None, "Historic": bHist,
            "HoldWallet": vWallets.get(x.get("IHOLDWLT")) if x.get("IHOLDWLT") else None,
            "Mode": x.get("VOUTMODE"),
            "Category": vCats.get(vSpent.get(x.get("ITRANSID"))) if x.get("ITRANSID") else None,
            "Note": x.get("VNOTE"), "Status": x["VSTATUS"], "VoidReason": x.get("VVOIDRSN"),
            "CanVoid": x["VSTATUS"] == "ACTIVE" and x["IUSERID"] == pUser["IUSERID"]
            and vGoal.get("VSTATUS") != "CANCELLED"
            and not (bHist and vG.get("BSETUPDONE") == "Y"),
        })
    return {"Entries": aOut}
