# =========================
# PENGINGAT - mengumpulkan pengingat terjadwal per user (dipakai lonceng & email harian, BRD 6.8)
# Setiap item punya kunci unik; kunci yang sudah tercatat di MYFFAFIN_LOGNOTIFS tidak dibuat lagi, jadi setiap
# pengingat hanya muncul sekali.
# Jenis berjatuh tempo memakai pemetaan per user (notify_kinds): satu pengingat per slot yang dicentang
# (H-7, H-5, H-3, H-2, H-1, Hari-H) saat sisa hari <= slot itu, dan sekali saat terlambat (LATE).
#   BILL   Tagihan cicilan / PayLater belum lunas
#   CARD   Tagihan kartu kredit (saldo minus, tanggal jatuh tempo IDUEDAY); tidak ada "terlambat"
#   RECUR  Transaksi berulang yang belum dikonfirmasi
#   TERM   Termin bayar item goal belum lunas
#   AGENDA Agenda Persiapan belum selesai (hanya untuk PIC-nya; tanpa PIC / BOTH = berdua)
#   CLOSE  Period Closing (untuk berdua): periode berakhir, sehari sebelum ditutup otomatis, setelah ditutup otomatis
#   SETOR  Dana kurang (tab Setoran): sekali per goal per periode kekurangan
#   CAP    Expense Cap periode berjalan: slot 80 (terpakai 80%) dan 100 (terlewati)
# Item: {Slots: [(slot, kunci)], Kind, Code, Params, Path}. Teks dibuat di notify_text (dua bahasa).
# =========================
import calendar
from datetime import date, timedelta

from core.money import out, to_dec
from core.timeutil import today_wib, wib_date
from services.closing import closing_auto as ca
from services.installment.installment_common import outstanding
from services.period import period_service as prd
from services.recurring.recurring_template import describe
from services.notify import notify_kinds as nk
from services.wallet.wallet_service import wallet_balances

sCOL_N = "MYFFAFIN_LOGNOTIFS"


def sent_keys(pDb, pKeys: list[str]) -> set:
    if not pKeys:
        return set()
    return {v["VNOTIFKEY"] for v in pDb[sCOL_N].find({"VNOTIFKEY": {"$in": pKeys}}, {"VNOTIFKEY": 1})}


def _due_slots(sBase: str, dDue: date, dToday: date, aOn: set, sH0Key: str | None = None) -> list[tuple[str, str]]:
    """Slot yang sudah 'jatuh' hari ini: H-x bila 0 <= sisa hari <= x, LATE bila sudah lewat."""
    nLeft = (dDue - dToday).days
    if nLeft < 0:
        return [("LATE", f"{sBase}:LATE")] if "LATE" in aOn else []
    return [(k, sH0Key if (k == "H0" and sH0Key) else f"{sBase}:{k}") for k, n in nk.vDAYS.items()
            if k in aOn and nLeft <= n]


def _on(vPref: dict, sKind: str) -> set:
    v = vPref.get(sKind) or {}
    if not v.get("On"):
        return set()
    return {k for k, c in v.get("Slots", {}).items() if c["App"] or c["Email"]}


def _window(aOn: set) -> int:
    """Hari terjauh yang perlu dilihat ke depan."""
    return max([nk.vDAYS[k] for k in aOn if k in nk.vDAYS] or [-1])


def _next_due(pToday: date, pDay: int) -> date:
    def on(y, m):
        return date(y, m, min(pDay, calendar.monthrange(y, m)[1]))
    dThis = on(pToday.year, pToday.month)
    if dThis >= pToday:
        return dThis
    y, m = (pToday.year + 1, 1) if pToday.month == 12 else (pToday.year, pToday.month + 1)
    return on(y, m)


def bills(pDb, pUserId: int, pToday: date, aOn: set) -> list[dict]:
    if not aOn:
        return []
    aS = list(pDb["MYFFAFIN_TXNSCHEDS"].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"},
                                              "BHISTORIC": {"$ne": "Y"}}).sort("DDUEDATE", 1))
    vC = {c["IINSTLID"]: c for c in pDb["MYFFAFIN_MSTINSTALLS"].find(
        {"IINSTLID": {"$in": [s["IINSTLID"] for s in aS]}})}
    aOut = []
    for s in aS:
        dDue = wib_date(s["DDUEDATE"])
        aSlots = _due_slots(f"BILL:{s['ISCHEDID']}", dDue, pToday, aOn)
        if not aSlots:
            continue
        c = vC.get(s["IINSTLID"], {})
        bConfirm = s.get("VMODE") == "ADJUSTMENT" and s.get("VCONFSTAT") != "CONFIRMED"
        bLate = dDue < pToday
        aOut.append({"Slots": aSlots, "Kind": "BILL",
                     "Code": "BILL_LATE" if bLate else "BILL_EST" if bConfirm else "BILL_DUE",
                     "Params": {"Name": c.get("VPROVIDER", "Installment"), "Seq": f"{s['ISEQNO']}/{c.get('ITENOR', '?')}",
                                "DDue": dDue.isoformat(), "Days": (dDue - pToday).days,
                                "MAmt": str(out(to_dec(s.get("MBASEAMT")) if bConfirm else outstanding(s)))},
                     "Path": f"/installments?period={s['VPERIODCD']}&focus=sched-{s['ISCHEDID']}"})
    return aOut


def cards(pDb, pUserId: int, pToday: date, aOn: set) -> list[dict]:
    if not aOn:
        return []
    aW = [w for w in pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE", "VWALLETTYP": "CREDIT"})
          if w.get("IDUEDAY")]
    if not aW:
        return []
    vBal = wallet_balances(pDb, aW)
    aOut = []
    for w in aW:
        if vBal[w["IWALLETID"]] >= 0:
            continue
        dDue = _next_due(pToday, int(w["IDUEDAY"]))
        aSlots = _due_slots(f"CARD:{w['IWALLETID']}:{dDue.isoformat()}", dDue, pToday, aOn)
        if aSlots:
            aOut.append({"Slots": aSlots, "Kind": "CARD", "Code": "CARD_DUE",
                         "Params": {"Name": w["VWALLETNM"], "DDue": dDue.isoformat(), "Days": (dDue - pToday).days,
                                    "MAmt": str(out(-vBal[w["IWALLETID"]]))},
                         "Path": "/transfers"})
    return aOut


def recurring(pDb, pUserId: int, pToday: date, aOn: set) -> list[dict]:
    if not aOn:
        return []
    sOldest = prd.oldest_open_code(pDb)
    dUntil = pToday + timedelta(days=max(0, _window(aOn)))
    aI = list(pDb["MYFFAFIN_TXNRECURS"].find({"IUSERID": pUserId, "VSTATUS": "PENDING", "VPERIODCD": {"$gte": sOldest}})
              .sort("DDUEDATE", 1))
    aI = [v for v in aI if wib_date(v["DDUEDATE"]) <= dUntil]
    if not aI:
        return []
    vOpen = {p["VPERIODCD"] for p in pDb[prd.sCOL_PERIODS].find(
        {"VPERIODCD": {"$in": list({v["VPERIODCD"] for v in aI})}, "VSTATUS": "OPEN"})}
    vTpl = {r["IRECURID"]: r for r in pDb["MYFFAFIN_MSTRECURS"].find(
        {"IRECURID": {"$in": [v["IRECURID"] for v in aI]}})}
    vW = {w["IWALLETID"]: w for w in pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUserId})}
    vCat = {c["ICATID"]: c for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    aOut = []
    for v in aI:
        vR = vTpl.get(v["IRECURID"])
        if v["VPERIODCD"] not in vOpen or not vR:
            continue
        dDue = wib_date(v["DDUEDATE"])
        # kunci Hari-H sama dengan versi lama ("RECUR:<id>") agar pengingat lama tidak terkirim ulang
        aSlots = _due_slots(f"RECUR:{v['IRECITID']}", dDue, pToday, aOn, sH0Key=f"RECUR:{v['IRECITID']}")
        if not aSlots:
            continue
        aOut.append({"Slots": aSlots, "Kind": "RECUR", "Code": "RECUR_LATE" if dDue < pToday else "RECUR_DUE",
                     "Params": {"Name": describe(pDb, vR, vW, vCat), "DDue": dDue.isoformat(),
                                "Days": (dDue - pToday).days, "MAmt": str(out(to_dec(v["MPLANAMT"])))},
                     "Path": f"/transactions?period={v['VPERIODCD']}"})
    return aOut


def closing(pDb, pToday: date) -> list[dict]:
    """Untuk berdua (kunci per user ditambahkan oleh pemanggil)."""
    nGrace = ca.grace_days(pDb)
    aOut = []
    for v in ca.pending_periods(pDb):
        dAuto = ca.auto_close_on(v, nGrace)
        sPath = f"/closing?period={v['VPERIODCD']}"
        aOut.append({"Slots": [("NOW", f"CLOSE:{v['VPERIODCD']}:ENDED")], "Kind": "CLOSE", "Code": "CLOSE_ENDED",
                     "Params": {"Label": v["VLABEL"], "DAuto": dAuto.isoformat()}, "Path": sPath})
        if pToday >= dAuto - timedelta(days=1):
            aOut.append({"Slots": [("NOW", f"CLOSE:{v['VPERIODCD']}:LAST")], "Kind": "CLOSE", "Code": "CLOSE_LAST",
                         "Params": {"Label": v["VLABEL"]}, "Path": sPath})
    for v in pDb[prd.sCOL_PERIODS].find({"VSTATUS": "CLOSED", "BAUTOCLOSE": "Y", "BAUTOACK": {"$ne": "Y"},
                                         "VPERIODCD": {"$gte": prd.oldest_open_code(pDb)}}):
        aOut.append({"Slots": [("NOW", f"CLOSE:{v['VPERIODCD']}:AUTO")], "Kind": "CLOSE", "Code": "CLOSE_AUTO", "Params": {"Label": v["VLABEL"]},
                     "Path": f"/closing?period={v['VPERIODCD']}"})
    return aOut


def _goals(pDb, pUserId: int) -> list[dict]:
    from services.goal.goal_items import item_budget_totals
    aG = [g for g in pDb["MYFFAFIN_MSTGOALS"].find({"VSTATUS": "ACTIVE"})
          if g["VSCOPE"] == "JOINT" or g["IOWNERID"] == pUserId]
    vHas = item_budget_totals(pDb, [g["IGOALID"] for g in aG]) if aG else {}
    return [g for g in aG if g["IGOALID"] in vHas or g.get("VEVENTDT")]


def goal_dates(pDb, pUser: dict, pToday: date, aTerm: set, aAgenda: set) -> list[dict]:
    """Termin bayar & agenda Persiapan sesuai slot yang dicentang."""
    from services.goal import goal_agenda as ga
    if not aTerm and not aAgenda:
        return []
    iMe = pUser["IUSERID"]
    nWin = max(_window(aTerm), _window(aAgenda))
    aOut = []
    for g in _goals(pDb, iMe):
        try:
            vA = ga.list_agenda(pDb, pUser, g["IGOALID"])
        except Exception:  # noqa: BLE001 - satu goal bermasalah tidak boleh menghentikan pengingat lain
            continue
        for r in vA["Items"]:
            if r["Status"] == "DONE" or r.get("Pic") not in (None, "BOTH", f"u{iMe}"):
                continue
            nLeft = r["DaysLeft"]
            if nLeft is None or nLeft > nWin:
                continue
            dDue = date.fromisoformat(r["Target"])
            sWhen = "LATE" if nLeft < 0 else "TODAY" if nLeft == 0 else "SOON"
            if r["Kind"] == "PAY":
                aSlots = _due_slots(f"TERM:{r['Key'][1:]}:{r['Target']}", dDue, pToday, aTerm)
                vP = {"Goal": g["VGOALNM"], "Name": r["Title"], "DDue": r["Target"], "Days": nLeft,
                      "MAmt": str(r.get("Remaining") or 0)}
                aOut.append({"Slots": aSlots, "Kind": "TERM", "Code": f"TERM_{sWhen}", "Params": vP,
                             "Path": f"/savings/{g['IGOALID']}?tab=budget&focus=item-{r['ItemId']}"})
            else:
                aSlots = _due_slots(f"AGENDA:{r['AgendaId']}:{r['Target']}", dDue, pToday, aAgenda)
                vP = {"Goal": g["VGOALNM"], "Title": r["Title"], "DDue": r["Target"], "Days": nLeft}
                aOut.append({"Slots": aSlots, "Kind": "AGENDA", "Code": f"AGENDA_{sWhen}", "Params": vP,
                             "Path": f"/savings/{g['IGOALID']}?tab=prep&focus=agenda-{r['Key']}"})
    return [x for x in aOut if x["Slots"]]


def setoran(pDb, pUser: dict) -> list[dict]:
    from services.overview.overview_service import goal_alerts
    aOut = []
    for w in goal_alerts(pDb, pUser):
        vP = {"Goal": w["Goal"], "Label": w["Label"], "MShort": str(w["Short"])}
        if w.get("Item"):
            vP.update({"Item": w["Item"], "MAmt": str(w["Amount"]), "DDue": w.get("Date")})
        aOut.append({"Slots": [("NOW", f"SETOR:{w['GoalId']}:{w['Period']}")], "Kind": "SETOR",
                     "Code": "SETOR_SHORT" if w.get("Item") else "SETOR_SHORT_NOITEM", "Params": vP,
                     "Path": f"/savings/{w['GoalId']}?tab=setoran"})
    return aOut


def cap(pDb, pUserId: int, aOn: set) -> list[dict]:
    from services.budget.budget_service import expense_cap
    if not aOn:
        return []
    vP = prd.current_period(pDb)
    c = expense_cap(pDb, pUserId, vP["VPERIODCD"])
    if c["Cap"] <= 0:
        return []
    dSpent = c["RoutineExpense"] + c["GoalOver"]
    dPct = dSpent / c["Cap"] * 100
    if dPct >= 100 and c["OverBy"] > 0 and "100" in aOn:
        return [{"Slots": [("100", f"CAP:{vP['VPERIODCD']}:OVER")], "Kind": "CAP", "Code": "CAP_OVER",
                 "Params": {"Label": vP["VLABEL"], "MOver": str(out(c["OverBy"]))}, "Path": "/budgets"}]
    if dPct >= 80 and "80" in aOn and not (dPct >= 100 and c["OverBy"] > 0):
        return [{"Slots": [("80", f"CAP:{vP['VPERIODCD']}:80")], "Kind": "CAP", "Code": "CAP_80",
                 "Params": {"Label": vP["VLABEL"], "Pct": int(dPct.to_integral_value(rounding="ROUND_FLOOR")),
                            "MSpent": str(out(dSpent)), "MCap": str(out(c["Cap"]))}, "Path": "/budgets"}]
    return []


def digest(pDb, pUser: dict, vPref: dict, pToday: date | None = None) -> list[dict]:
    """Semua pengingat terjadwal user hari ini sesuai pemetaan (belum disaring dengan catatan terkirim)."""
    dToday = pToday or today_wib()
    iMe = pUser["IUSERID"]
    aItems = bills(pDb, iMe, dToday, _on(vPref, "BILL")) + cards(pDb, iMe, dToday, _on(vPref, "CARD"))
    aItems += recurring(pDb, iMe, dToday, _on(vPref, "RECUR"))
    if _on(vPref, "CLOSE"):
        aItems += closing(pDb, dToday)
    aItems += goal_dates(pDb, pUser, dToday, _on(vPref, "TERM"), _on(vPref, "AGENDA"))
    if _on(vPref, "SETOR"):
        aItems += setoran(pDb, pUser)
    aItems += cap(pDb, iMe, _on(vPref, "CAP"))
    for x in aItems:
        x["Slots"] = [(sSlot, f"{sKey}:U{iMe}") for sSlot, sKey in x["Slots"]]
    return aItems
