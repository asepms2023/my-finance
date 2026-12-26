# =========================
# PENGINGAT - mengumpulkan pengingat terjadwal per user (dipakai lonceng & email harian, BRD 6.8)
# Setiap item punya kunci unik; kunci yang sudah tercatat di MYFFAFIN_LOGNOTIFS tidak dibuat lagi, jadi setiap
# pengingat hanya muncul sekali.
#   BILL   Tagihan cicilan / PayLater belum lunas: sekali per pilihan H-x di Settings (ANOTIFDAYS)
#   CARD   Tagihan kartu kredit (saldo minus, tanggal jatuh tempo IDUEDAY): aturan H-x yang sama
#   RECUR  Recurring yang sudah jatuh tempo dan belum dikonfirmasi: sekali
#   CLOSE  Period Closing (untuk berdua): periode berakhir, sehari sebelum ditutup otomatis, setelah ditutup otomatis
#   TERM   Termin bayar item goal belum lunas: sekali saat masuk H-3, sekali saat terlambat
#   AGENDA Agenda Persiapan belum selesai: sekali saat masuk H-3, sekali saat terlambat (hanya untuk PIC-nya;
#          tanpa PIC / BOTH = berdua)
#   SETOR  Dana kurang (tab Setoran): sekali per goal per periode kekurangan
#   CAP    Expense Cap periode berjalan: sekali saat terpakai 80%, sekali saat terlewati
# Item: {Keys, Kind, Code, Params, Path, Due}. Teks dibuat di notify_text (dua bahasa).
# =========================
import calendar
from datetime import date, timedelta

from core.money import out, to_dec
from core.timeutil import today_wib, wib_date
from services.closing import closing_auto as ca
from services.installment.installment_common import outstanding
from services.period import period_service as prd
from services.recurring.recurring_template import describe
from services.wallet.wallet_service import wallet_balances

sCOL_N = "MYFFAFIN_LOGNOTIFS"
nSOON = 3  # termin & agenda goal: diingatkan sekali saat sisa <= 3 hari


def sent_keys(pDb, pKeys: list[str]) -> set:
    if not pKeys:
        return set()
    return {v["VNOTIFKEY"] for v in pDb[sCOL_N].find({"VNOTIFKEY": {"$in": pKeys}}, {"VNOTIFKEY": 1})}


def _offsets(pDb) -> list[int]:
    aDays = prd.get_global_config(pDb).get("ANOTIFDAYS") or [3, 1, 0]
    return sorted({int(n) for n in aDays}, reverse=True)


def _due_item(pId: str, pDue: date, pToday: date, pOffsets: list[int]) -> list[str]:
    """Kunci H-x yang sudah 'jatuh' hari ini (0 <= sisa hari <= x). Kosong = belum waktunya / sudah lewat."""
    nLeft = (pDue - pToday).days
    if nLeft < 0:
        return []
    return [f"{pId}:H{k}" for k in pOffsets if nLeft <= k]


def _next_due(pToday: date, pDay: int) -> date:
    def on(y, m):
        return date(y, m, min(pDay, calendar.monthrange(y, m)[1]))
    dThis = on(pToday.year, pToday.month)
    if dThis >= pToday:
        return dThis
    y, m = (pToday.year + 1, 1) if pToday.month == 12 else (pToday.year, pToday.month + 1)
    return on(y, m)


def bills(pDb, pUserId: int, pToday: date, pOffsets: list[int]) -> list[dict]:
    aS = list(pDb["MYFFAFIN_TXNSCHEDS"].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"},
                                              "BHISTORIC": {"$ne": "Y"}}).sort("DDUEDATE", 1))
    vC = {c["IINSTLID"]: c for c in pDb["MYFFAFIN_MSTINSTALLS"].find(
        {"IINSTLID": {"$in": [s["IINSTLID"] for s in aS]}})}
    aOut = []
    for s in aS:
        dDue = wib_date(s["DDUEDATE"])
        aKeys = _due_item(f"BILL:{s['ISCHEDID']}", dDue, pToday, pOffsets)
        if not aKeys:
            continue
        c = vC.get(s["IINSTLID"], {})
        bConfirm = s.get("VMODE") == "ADJUSTMENT" and s.get("VCONFSTAT") != "CONFIRMED"
        aOut.append({"Keys": aKeys, "Kind": "BILL", "Due": dDue, "Code": "BILL_EST" if bConfirm else "BILL_DUE",
                     "Params": {"Name": c.get("VPROVIDER", "Installment"), "Seq": f"{s['ISEQNO']}/{c.get('ITENOR', '?')}",
                                "DDue": dDue.isoformat(),
                                "MAmt": str(out(to_dec(s.get("MBASEAMT")) if bConfirm else outstanding(s)))},
                     "Path": f"/installments?period={s['VPERIODCD']}&focus=sched-{s['ISCHEDID']}"})
    return aOut


def cards(pDb, pUserId: int, pToday: date, pOffsets: list[int]) -> list[dict]:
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
        aKeys = _due_item(f"CARD:{w['IWALLETID']}:{dDue.isoformat()}", dDue, pToday, pOffsets)
        if aKeys:
            aOut.append({"Keys": aKeys, "Kind": "CARD", "Due": dDue, "Code": "CARD_DUE",
                         "Params": {"Name": w["VWALLETNM"], "DDue": dDue.isoformat(),
                                    "MAmt": str(out(-vBal[w["IWALLETID"]]))},
                         "Path": "/transfers"})
    return aOut


def recurring(pDb, pUserId: int, pToday: date) -> list[dict]:
    sOldest = prd.oldest_open_code(pDb)
    aI = list(pDb["MYFFAFIN_TXNRECURS"].find({"IUSERID": pUserId, "VSTATUS": "PENDING", "VPERIODCD": {"$gte": sOldest}})
              .sort("DDUEDATE", 1))
    aI = [v for v in aI if wib_date(v["DDUEDATE"]) <= pToday]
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
        aOut.append({"Keys": [f"RECUR:{v['IRECITID']}"], "Kind": "RECUR", "Due": dDue, "Code": "RECUR_DUE",
                     "Params": {"Name": describe(pDb, vR, vW, vCat), "DDue": dDue.isoformat(),
                                "MAmt": str(out(to_dec(v["MPLANAMT"])))},
                     "Path": f"/transactions?period={v['VPERIODCD']}"})
    return aOut


def closing(pDb, pToday: date) -> list[dict]:
    """Untuk berdua (kunci per user ditambahkan oleh pemanggil)."""
    nGrace = ca.grace_days(pDb)
    aOut = []
    for v in ca.pending_periods(pDb):
        dEnd = wib_date(v["DEND"])
        dAuto = ca.auto_close_on(v, nGrace)
        sPath = f"/closing?period={v['VPERIODCD']}"
        aOut.append({"Keys": [f"CLOSE:{v['VPERIODCD']}:ENDED"], "Kind": "CLOSE", "Due": dEnd, "Code": "CLOSE_ENDED",
                     "Params": {"Label": v["VLABEL"], "DAuto": dAuto.isoformat()}, "Path": sPath})
        if pToday >= dAuto - timedelta(days=1):
            aOut.append({"Keys": [f"CLOSE:{v['VPERIODCD']}:LAST"], "Kind": "CLOSE", "Due": dAuto, "Code": "CLOSE_LAST",
                         "Params": {"Label": v["VLABEL"]}, "Path": sPath})
    for v in pDb[prd.sCOL_PERIODS].find({"VSTATUS": "CLOSED", "BAUTOCLOSE": "Y", "BAUTOACK": {"$ne": "Y"},
                                         "VPERIODCD": {"$gte": prd.oldest_open_code(pDb)}}):
        aOut.append({"Keys": [f"CLOSE:{v['VPERIODCD']}:AUTO"], "Kind": "CLOSE", "Due": wib_date(v["DEND"]),
                     "Code": "CLOSE_AUTO", "Params": {"Label": v["VLABEL"]},
                     "Path": f"/closing?period={v['VPERIODCD']}"})
    return aOut


def _goals(pDb, pUserId: int) -> list[dict]:
    from services.goal.goal_items import item_budget_totals
    aG = [g for g in pDb["MYFFAFIN_MSTGOALS"].find({"VSTATUS": "ACTIVE"})
          if g["VSCOPE"] == "JOINT" or g["IOWNERID"] == pUserId]
    vHas = item_budget_totals(pDb, [g["IGOALID"] for g in aG]) if aG else {}
    return [g for g in aG if g["IGOALID"] in vHas or g.get("VEVENTDT")]


def goal_dates(pDb, pUser: dict, pToday: date) -> list[dict]:
    """Termin bayar & agenda Persiapan: H-3 dan terlambat, masing-masing sekali."""
    from services.goal import goal_agenda as ga
    iMe = pUser["IUSERID"]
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
            if nLeft is None or nLeft > nSOON:
                continue
            bLate = nLeft < 0
            sWhen = "LATE" if bLate else f"H{nSOON}"
            if r["Kind"] == "PAY":
                sBase, sKind = f"TERM:{r['Key'][1:]}:{r['Target']}", "TERM"
                sCode = "TERM_LATE" if bLate else "TERM_TODAY" if nLeft == 0 else "TERM_SOON"
                vP = {"Goal": g["VGOALNM"], "Name": r["Title"], "DDue": r["Target"], "Days": nLeft,
                      "MAmt": str(r.get("Remaining") or 0)}
                sPath = f"/savings/{g['IGOALID']}?tab=budget&focus=item-{r['ItemId']}"
            else:
                sBase, sKind = f"AGENDA:{r['AgendaId']}:{r['Target']}", "AGENDA"
                sCode = "AGENDA_LATE" if bLate else "AGENDA_TODAY" if nLeft == 0 else "AGENDA_SOON"
                vP = {"Goal": g["VGOALNM"], "Title": r["Title"], "DDue": r["Target"], "Days": nLeft}
                sPath = f"/savings/{g['IGOALID']}?tab=prep&focus=agenda-{r['Key']}"
            aOut.append({"Keys": [f"{sBase}:{sWhen}"], "Kind": sKind, "Due": date.fromisoformat(r["Target"]),
                         "Code": sCode, "Params": vP, "Path": sPath})
    return aOut


def setoran(pDb, pUser: dict) -> list[dict]:
    from services.overview.overview_service import goal_alerts
    aOut = []
    for w in goal_alerts(pDb, pUser):
        vP = {"Goal": w["Goal"], "Label": w["Label"], "MShort": str(w["Short"])}
        if w.get("Item"):
            vP.update({"Item": w["Item"], "MAmt": str(w["Amount"]), "DDue": w.get("Date")})
        aOut.append({"Keys": [f"SETOR:{w['GoalId']}:{w['Period']}"], "Kind": "SETOR", "Due": None,
                     "Code": "SETOR_SHORT" if w.get("Item") else "SETOR_SHORT_NOITEM", "Params": vP,
                     "Path": f"/savings/{w['GoalId']}?tab=setoran"})
    return aOut


def cap(pDb, pUserId: int) -> list[dict]:
    from services.budget.budget_service import expense_cap
    vP = prd.current_period(pDb)
    c = expense_cap(pDb, pUserId, vP["VPERIODCD"])
    if c["Cap"] <= 0:
        return []
    dSpent = c["RoutineExpense"] + c["GoalOver"]
    dPct = dSpent / c["Cap"] * 100
    if dPct >= 100 and c["OverBy"] > 0:
        return [{"Keys": [f"CAP:{vP['VPERIODCD']}:OVER"], "Kind": "CAP", "Due": None, "Code": "CAP_OVER",
                 "Params": {"Label": vP["VLABEL"], "MOver": str(out(c["OverBy"]))}, "Path": "/budgets"}]
    if dPct >= 80:
        return [{"Keys": [f"CAP:{vP['VPERIODCD']}:80"], "Kind": "CAP", "Due": None, "Code": "CAP_80",
                 "Params": {"Label": vP["VLABEL"], "Pct": int(dPct.to_integral_value(rounding="ROUND_FLOOR")),
                            "MSpent": str(out(dSpent)), "MCap": str(out(c["Cap"]))}, "Path": "/budgets"}]
    return []


def digest(pDb, pUser: dict, pToday: date | None = None, pKinds: set | None = None) -> list[dict]:
    """Semua pengingat terjadwal user hari ini (belum disaring dengan catatan terkirim). pKinds: jenis yang perlu
    dihitung (jenis yang dimatikan di aplikasi & email tidak dihitung sama sekali)."""
    dToday = pToday or today_wib()
    aOff = _offsets(pDb)
    iMe = pUser["IUSERID"]

    def want(s):
        return pKinds is None or s in pKinds

    aItems = []
    if want("BILL"):
        aItems += bills(pDb, iMe, dToday, aOff)
    if want("CARD"):
        aItems += cards(pDb, iMe, dToday, aOff)
    if want("RECUR"):
        aItems += recurring(pDb, iMe, dToday)
    if want("CLOSE"):
        aItems += closing(pDb, dToday)
    if want("TERM") or want("AGENDA"):
        aItems += [x for x in goal_dates(pDb, pUser, dToday) if want(x["Kind"])]
    if want("SETOR"):
        aItems += setoran(pDb, pUser)
    if want("CAP"):
        aItems += cap(pDb, iMe)
    for x in aItems:
        x["Keys"] = [f"{k}:U{iMe}" for k in x["Keys"]]
    return aItems
