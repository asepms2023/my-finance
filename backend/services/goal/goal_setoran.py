# =========================
# SETORAN (rencana dana per periode untuk goal ber-pos)
# Menjawab: "uangnya sudah ada belum saat vendor minta dibayar?"
#
# Yang disimpan hanya rencana dana per periode di dokumen goal: APLAN [{VPERIODCD, MAMOUNT, VNOTE}].
# Selebihnya dihitung langsung (tidak ada salinan yang bisa tertinggal):
# - Jatuh tempo  : termin Jadwal bayar yang belum lunas (per tanggal jatuh tempo);
#                  item tanpa jadwal -> tanggal agenda terbuka paling awal (item itu, atau induknya);
#                  selebihnya "belum terjadwal" -> periode Hari-H (ditandai). Termin lewat tanggal -> periode berjalan.
#                  Sisa anggaran pos yang belum dirinci ke item juga "belum terjadwal".
# - Dana         : saldo tabungan goal sekarang + rencana dana. Periode berjalan: rencana dikurangi yang sudah
#                  terealisasi periode ini (setoran ke goal + bayar item langsung dari uang bulanan).
# - Sisa berjalan: dana s.d. periode itu − jatuh tempo s.d. periode itu. Minus = kurang.
# - Saran        : satu angka rata untuk periode yang rencananya kosong, terkecil yang membuat tidak ada periode
#                  minus (dibulatkan ke atas Rp 1.000). Periode yang sudah diisi tidak diubah.
# =========================
from datetime import date, timedelta
from decimal import ROUND_CEILING, Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.reqcache import cached
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services.goal import goal_items as gi
from services.goal.goal_progress import item_state
from services.goal.goal_service import (
    assert_can_edit,
    goal_balances,
    sCOL_G,
    sCOL_X,
    share_of,
)
from services.period import period_core as pc
from services.period import period_service as prd
from services.transaction.txn_common import TxnError

nMAX_NOTE = 60


def _code_for(pDb, pDate: date, pStartDay: int) -> str:
    """Kode periode untuk tanggal (periode yang sudah ada dipakai bila ada; tanpa membuat periode baru)."""
    def calc():
        v = pDb["MYFFAFIN_MSTPERIODS"].find_one({"DSTART": {"$lte": wib_start(pDate)}, "DEND": {"$gte": wib_start(pDate)}},
                                                {"VPERIODCD": 1})
        return v["VPERIODCD"] if v else pc.natural_code_for(pDate, pStartDay)
    return cached(("prd-code", pDate), calc)


def _range(pDb, pCode: str, pStartDay: int) -> tuple[date, date]:
    """Tanggal awal & akhir periode (periode yang sudah ada di DB, selain itu periode alami)."""
    v = pDb["MYFFAFIN_MSTPERIODS"].find_one({"VPERIODCD": pCode}, {"DSTART": 1, "DEND": 1})
    if v:
        return wib_date(v["DSTART"]), wib_date(v["DEND"])
    return pc.natural_start(pCode, pStartDay), pc.natural_start(pc.add_months(pCode, 1), pStartDay) - timedelta(days=1)


def _plans(pGoal: dict) -> dict:
    return {p["VPERIODCD"]: {"Amount": to_dec(p.get("MAMOUNT")), "Note": p.get("VNOTE") or ""}
            for p in pGoal.get("APLAN") or []}


def _dues(vTree: dict, sToday: str) -> list[dict]:
    """Semua kebutuhan bayar yang belum lunas: {Item, Path, Name, Amount, Date|None, Source, Key, Late}."""
    aOut = []

    def open_agenda(n):
        a = sorted(x["Target"] for x in n.get("Agendas") or [] if not x.get("Done"))
        return a[0] if a else None

    def walk(n, aPath, sAncAgenda):
        if n["Status"] == "CANCELLED":
            return dZERO
        sPath = " › ".join([*aPath, n["Name"]])
        sAg = open_agenda(n) or sAncAgenda
        dRem = to_dec(n["Remaining"])
        aLive = [k for k in n["Children"] if k["Status"] != "CANCELLED"]
        if aLive:
            dKids = sum((walk(k, [*aPath, n["Name"]], sAg) for k in aLive), dZERO)
            dExtra = dRem - dKids
            if dExtra > 0:  # sisa anggaran pos yang belum dirinci ke item
                aOut.append({"Item": n["ItemId"], "Path": sPath, "Name": n["Name"], "Amount": dExtra, "Date": None,
                             "Source": "UNALLOC", "Key": f"u{n['ItemId']}", "Late": False})
            elif dExtra < 0:  # bayar langsung di pos (bukan di item): kurangi kebutuhan isinya, dari yang paling akhir
                dCut = -dExtra
                for d in sorted([x for x in aOut if x["Path"].startswith(sPath + " › ")],
                                key=lambda x: x["Date"] or "9999", reverse=True):
                    if dCut <= 0:
                        break
                    dTake = min(dCut, d["Amount"])
                    d["Amount"] -= dTake
                    dCut -= dTake
            return max(dZERO, dRem)
        dLeft = max(dZERO, dRem)
        if dLeft <= 0:
            return dZERO
        dTerms = dZERO
        for t in n.get("Terms") or []:
            dT = to_dec(t["Remaining"])
            if dT <= 0:
                continue
            dT = min(dT, dLeft - dTerms)
            if dT <= 0:
                break
            dTerms += dT
            aOut.append({"Item": n["ItemId"], "Path": sPath, "Name": f"{t['Name']} · {n['Name']}", "Amount": dT,
                         "Date": t["Due"], "Source": "TERM", "Key": f"p{n['ItemId']}-{t['No']}", "Late": t["Due"] < sToday})
        dRest = dLeft - dTerms
        if dRest > 0:
            aOut.append({"Item": n["ItemId"], "Path": sPath, "Name": n["Name"], "Amount": dRest,
                         "Date": None if n.get("Terms") else sAg, "Source": "AGENDA" if sAg and not n.get("Terms") else "NODATE",
                         "Key": f"i{n['ItemId']}", "Late": bool(sAg and sAg < sToday and not n.get("Terms"))})
        return dLeft

    for r in vTree["Items"]:
        walk(r, [], None)
    return [d for d in aOut if d["Amount"] > 0]


def view(pDb, pUser: dict, pGoalId: int) -> dict:
    vGoal = pDb[sCOL_G].find_one({"IGOALID": pGoalId})
    if not vGoal:
        raise TxnError(404, "Goal not found")
    vTree = gi.tree(pDb, pUser, pGoalId)  # juga memeriksa hak lihat
    dToday = today_wib()
    sToday = dToday.isoformat()
    nStartDay = int(pc.get_global_config(pDb)["ISTARTDAY"])
    sCur = prd.current_period(pDb)["VPERIODCD"]
    aDues = _dues(vTree, sToday)

    # periode terakhir: Hari-H, selain itu deadline goal; diperpanjang bila ada jatuh tempo sesudahnya.
    # Tanpa Hari-H DAN tanpa deadline: item tanpa tanggal TIDAK dianggap jatuh tempo (dulu ditumpuk di periode
    # berjalan dan memicu peringatan "kurang" palsu) -> hanya ditampilkan sebagai "belum terjadwal".
    sEndKind = "event" if vGoal.get("VEVENTDT") else ("deadline" if vGoal.get("VDEADPRD") else "none")
    aUnsched = [d for d in aDues if not d["Date"]] if sEndKind == "none" else []
    if aUnsched:
        aDues = [d for d in aDues if d["Date"]]
    sEnd = _code_for(pDb, date.fromisoformat(vGoal["VEVENTDT"]), nStartDay) if vGoal.get("VEVENTDT") else (
        vGoal.get("VDEADPRD") or sCur)
    for d in aDues:
        if d["Date"]:
            d["Period"] = max(sCur, _code_for(pDb, date.fromisoformat(d["Date"]), nStartDay))
    sEnd = max([sEnd, sCur] + [d["Period"] for d in aDues if d.get("Period")])
    for d in aDues:
        if not d.get("Period"):
            d["Period"] = sEnd
    aCodes = [pc.add_months(sCur, i) for i in range(pc.code_diff(sEnd, sCur) + 1)]

    vPlan = _plans(vGoal)
    dBal = goal_balances(pDb, [pGoalId])[pGoalId]
    # yang sudah terealisasi periode berjalan: setoran ke goal (masuk) + bayar item langsung dari uang bulanan
    dDep = sum((to_dec(x["MAMOUNT"]) for x in pDb[sCOL_X].find(
        {"IGOALID": pGoalId, "VSTATUS": "ACTIVE", "VDIRECTION": "IN", "VPERIODCD": sCur, "BHISTORIC": {"$ne": "Y"}},
        {"MAMOUNT": 1})), dZERO)
    vSt = item_state(pDb, [vGoal], sCur).get(pGoalId)
    dDirect = sum(vSt["Direct"].values(), dZERO) if vSt else dZERO
    dDone = dDep + dDirect

    # baris per periode
    aRows, dRun = [], dBal
    for i, k in enumerate(aCodes):
        aIn = sorted([d for d in aDues if d["Period"] == k], key=lambda d: (d["Date"] or "9999", d["Name"]))
        dDue = sum((d["Amount"] for d in aIn), dZERO)
        vP = vPlan.get(k)
        dPlan = vP["Amount"] if vP else None
        dUse = (max(dZERO, (dPlan or dZERO) - dDone) if i == 0 else (dPlan or dZERO))
        dBefore = dRun + dUse
        dRun = dBefore - dDue
        dS, dE = _range(pDb, k, nStartDay)
        aRows.append({"Period": k, "Label": pc.make_label(k), "From": dS.isoformat(), "To": dE.isoformat(), "Kind": "current" if i == 0 else ("event" if k == sEnd and vGoal.get("VEVENTDT") else "future"),
                      "Plan": out(dPlan) if dPlan is not None else None, "Note": vP["Note"] if vP else "",
                      "Done": out(dDone) if i == 0 else None, "Start": out(dBal) if i == 0 else None,
                      "Funds": out(dBefore), "Due": out(dDue), "Running": out(dRun),
                      "Items": [{"Name": d["Name"], "Path": d["Path"], "ItemId": d["Item"], "Amount": out(d["Amount"]),
                                 "Date": d["Date"], "Source": d["Source"], "Key": d["Key"], "Late": d["Late"]} for d in aIn]})

    # saran rata untuk periode kosong
    vSug = _suggest(aRows, aCodes, vPlan, dBal, dDone)
    for r in aRows:
        r["Suggest"] = out(vSug[r["Period"]]) if r["Plan"] is None and r["Period"] in vSug else None

    dLeft = sum((d["Amount"] for d in aDues + aUnsched), dZERO)
    dPlanned = sum((vPlan[k]["Amount"] for k in aCodes if k in vPlan), dZERO)
    vShort = next((r for r in aRows if r["Running"] < 0), None)
    vWarn = None
    if vShort:
        vBig = max(vShort["Items"], key=lambda x: x["Amount"]) if vShort["Items"] else None
        vWarn = {"Period": vShort["Period"], "Label": vShort["Label"], "Short": -vShort["Running"],
                 "Funds": vShort["Funds"], "Item": vBig["Name"] if vBig else None, "Amount": vBig["Amount"] if vBig else None,
                 "Date": vBig["Date"] if vBig else None, "ItemId": vBig["ItemId"] if vBig else None,
                 "Source": vBig["Source"] if vBig else None}
    aNoDate = [d for d in aDues if d["Source"] in ("NODATE", "UNALLOC")] + aUnsched
    vNext = min((d for d in aDues if d["Date"] and not d["Late"]), key=lambda d: d["Date"], default=None)
    aLate = [d for d in aDues if d["Late"]]
    return {
        "GoalId": pGoalId, "Name": vGoal["VGOALNM"], "Scope": vGoal["VSCOPE"], "CanEdit": vTree["CanEdit"],
        "Current": sCur, "End": sEnd, "EndKind": sEndKind, "EventDate": vGoal.get("VEVENTDT"), "Today": sToday,
        "Balance": out(dBal), "DoneThisPeriod": out(dDone), "Deposited": out(dDep), "PaidDirect": out(dDirect),
        "Left": out(dLeft), "Scheduled": out(dLeft - sum((d["Amount"] for d in aNoDate), dZERO)),
        "Planned": out(dPlanned),
        "Final": aRows[-1]["Running"] if aRows else 0,
        "Shares": [{"Name": p["Name"], "Pct": p["DefaultPct"], "IsMe": p["IsMe"]} for p in vTree["People"]] if vGoal["VSCOPE"] == "JOINT" else [],
        "Next": {"Name": vNext["Name"], "Amount": out(vNext["Amount"]), "Date": vNext["Date"],
                 "DaysLeft": (date.fromisoformat(vNext["Date"]) - dToday).days, "ItemId": vNext["Item"]} if vNext else None,
        "Late": {"Count": len(aLate), "Amount": out(sum((d["Amount"] for d in aLate), dZERO)),
                 "Names": [d["Name"] for d in aLate][:3]},
        "Warning": vWarn,
        "NoDate": {"Count": len(aNoDate), "Amount": out(sum((d["Amount"] for d in aNoDate), dZERO)),
                   "Items": [{"Name": d["Path"], "Amount": out(d["Amount"]), "ItemId": d["Item"], "Source": d["Source"]} for d in aNoDate]},
        "Suggest": out(max(vSug.values())) if vSug else None,
        "Rows": aRows,
    }


def _suggest(aRows, aCodes, vPlan, dBal, dDone) -> dict:
    """Saran per periode kosong: jumlah terkecil & serata mungkin supaya sisa berjalan tidak pernah minus.
    Bertahap: cari titik terberat (kekurangan kumulatif ÷ jumlah periode kosong s.d. titik itu), periode kosong
    sampai titik itu diberi angka yang sama, lalu ulangi untuk sisanya. Hasilnya menurun / nol setelah tagihan
    terakhir (tidak menabung berlebihan). Periode berjalan yang kosong: saran ikut menutup yang sudah terealisasi
    (rencana periode berjalan dikurangi yang sudah dibayar / disetor). Dibulatkan ke atas Rp 1.000."""
    n = len(aCodes)
    aDue = [to_dec(r["Due"]) for r in aRows]
    aFix = []
    for i, k in enumerate(aCodes):
        if k in vPlan:
            d = vPlan[k]["Amount"]
            aFix.append(max(dZERO, d - dDone) if i == 0 else d)
        else:
            aFix.append(None)
    vOut, idx, dBase = {}, 0, dBal
    while idx < n:
        dCumDue = dCumFix = dZERO
        nEmpty, dBest, iBest = 0, dZERO, None
        for m in range(idx, n):
            dCumDue += aDue[m]
            if aFix[m] is None:
                nEmpty += 1
                if m == 0:
                    dCumFix -= dDone  # periode berjalan kosong: yang sudah terealisasi mengurangi rencananya nanti
            else:
                dCumFix += aFix[m]
            if nEmpty:
                dR = (dCumDue - dBase - dCumFix) / nEmpty
                if dR > dBest:
                    dBest, iBest = dR, m
        if iBest is None:  # tidak ada kekurangan lagi: periode kosong sisanya 0
            for m in range(idx, n):
                if aFix[m] is None:
                    vOut[aCodes[m]] = dZERO
            break
        dL = (dBest / 1000).to_integral_value(rounding=ROUND_CEILING) * 1000
        for m in range(idx, iBest + 1):
            if aFix[m] is None:
                vOut[aCodes[m]] = dL
                dBase += max(dZERO, dL - dDone) if m == 0 else dL
            else:
                dBase += aFix[m]
            dBase -= aDue[m]
        idx = iBest + 1
    return vOut


def set_plan(pDb, pUser: dict, pGoalId: int, pRows: list[dict]) -> None:
    """Simpan rencana dana beberapa periode sekaligus. amount kosong = hapus rencana periode itu."""
    vGoal = assert_can_edit(pDb[sCOL_G].find_one({"IGOALID": pGoalId}), pUser)
    sCur = prd.current_period(pDb)["VPERIODCD"]
    vPlan = {p["VPERIODCD"]: p for p in vGoal.get("APLAN") or [] if p["VPERIODCD"] >= sCur}  # periode lewat dibuang
    for r in pRows or []:
        sCode = str(r.get("period") or "")
        try:
            pc.code_to_ym(sCode)
        except Exception:
            raise TxnError(422, "Period is invalid") from None
        if sCode < sCur:
            raise TxnError(422, "Past periods cannot be planned")
        if pc.code_diff(sCode, sCur) > 60:
            raise TxnError(422, "Plan at most 5 years ahead")
        vAmt = r.get("amount")
        if vAmt in (None, ""):
            vPlan.pop(sCode, None)
            continue
        try:
            dAmt = parse_amount(vAmt, "Planned amount")
        except MoneyError as e:
            raise TxnError(422, str(e)) from None
        sNote = str(r.get("note") or "").strip()[:nMAX_NOTE]
        vPlan[sCode] = {"VPERIODCD": sCode, "MAMOUNT": to_d128(dAmt), "VNOTE": sNote or None}
    aPlan = [vPlan[k] for k in sorted(vPlan)]
    pDb[sCOL_G].update_one({"IGOALID": pGoalId}, {"$set": {"APLAN": aPlan, "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_PLAN_SAVED", "GOAL", pGoalId, {"Periods": len(aPlan)})


def my_plan_part(pDb, pUserId: int, sCur: str) -> dict:
    """Untuk Budgets: bagian saya dari rencana dana periode berjalan semua goal yang punya rencana."""
    aGoals, dPart = [], dZERO
    for g in pDb[sCOL_G].find({"VSTATUS": "ACTIVE", "APLAN.VPERIODCD": sCur}):
        dShare = share_of(g, pUserId)
        if dShare <= 0:
            continue
        p = next(x for x in g["APLAN"] if x["VPERIODCD"] == sCur)
        d = (to_dec(p["MAMOUNT"]) * dShare).quantize(Decimal(1))
        if d > 0:
            dPart += d
            aGoals.append({"GoalId": g["IGOALID"], "Name": g["VGOALNM"], "Amount": out(d)})
    return {"Part": dPart, "Goals": aGoals}
