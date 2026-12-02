# =========================
# PENGINGAT EMAIL - mengumpulkan isi email harian per user (PROCMYFFAFINSENDNOTIF, BRD 6.8)
# Setiap item punya kunci unik (VNOTIFKEY); item yang kuncinya sudah tercatat di MYFFAFIN_LOGNOTIFS tidak dikirim
# lagi, jadi setiap pengingat hanya terkirim sekali.
#   - Tagihan cicilan / PayLater belum lunas: sekali per pilihan H-x di Settings (ANOTIFDAYS), dikirim pada hari
#     pertama tagihan masuk jendela "≤ x hari lagi" (tagihan yang dicatat terlambat tetap diingatkan)
#   - Tagihan kartu kredit (saldo minus, tanggal jatuh tempo IDUEDAY): aturan H-x yang sama
#   - Recurring yang sudah jatuh tempo dan belum dikonfirmasi: sekali
#   - Period Closing (untuk berdua): hari pertama setelah periode berakhir, sehari sebelum ditutup otomatis,
#     dan pemberitahuan setelah ditutup otomatis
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


def rp(pValue) -> str:
    return "Rp " + f"{out(pValue):,.0f}".replace(",", ".")


def fmt(pDate: date) -> str:
    return pDate.strftime("%d %b %Y")


def sent_keys(pDb, pKeys: list[str]) -> set:
    if not pKeys:
        return set()
    return {v["VNOTIFKEY"] for v in pDb[sCOL_N].find({"VNOTIFKEY": {"$in": pKeys}}, {"VNOTIFKEY": 1})}


def _offsets(pDb) -> list[int]:
    aDays = prd.get_global_config(pDb).get("ANOTIFDAYS") or [3, 1, 0]
    return sorted({int(n) for n in aDays}, reverse=True)


def _due_item(pId: str, pDue: date, pToday: date, pOffsets: list[int]) -> list[str]:
    """Kunci H-x yang sudah 'jatuh' hari ini (0 ≤ sisa hari ≤ x). Kosong = belum waktunya / sudah lewat."""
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
        sAmt = rp(outstanding(s)) if not bConfirm else f"about {rp(to_dec(s.get('MBASEAMT')))} (confirm the amount)"
        aOut.append({"Keys": aKeys, "Kind": "BILL", "Due": dDue,
                     "Text": f"{c.get('VPROVIDER', 'Installment')} {s['ISEQNO']}/{c.get('ITENOR', '?')}"
                             f" · due {fmt(dDue)} · {sAmt}",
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
            aOut.append({"Keys": aKeys, "Kind": "CARD", "Due": dDue,
                         "Text": f"{w['VWALLETNM']} credit card bill · due {fmt(dDue)} · {rp(-vBal[w['IWALLETID']])}",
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
        aOut.append({"Keys": [f"RECUR:{v['IRECITID']}"], "Kind": "RECUR", "Due": dDue,
                     "Text": f"{describe(pDb, vR, vW, vCat)} · {fmt(dDue)} · {rp(v['MPLANAMT'])} · confirm or skip",
                     "Path": f"/transactions?period={v['VPERIODCD']}"})
    return aOut


def closing(pDb, pToday: date) -> list[dict]:
    """Untuk berdua (kunci per user ditambahkan oleh pemanggil)."""
    nGrace = ca.grace_days(pDb)
    aOut = []
    for v in ca.pending_periods(pDb):
        dEnd = wib_date(v["DEND"])
        dAuto = ca.auto_close_on(v, nGrace)
        aOut.append({"Keys": [f"CLOSE:{v['VPERIODCD']}:ENDED"], "Kind": "CLOSE", "Due": dEnd,
                     "Text": f"{v['VLABEL']} has ended. Check your wallet balances and close it "
                             f"(it closes automatically on {fmt(dAuto)}).",
                     "Path": f"/closing?period={v['VPERIODCD']}"})
        if pToday >= dAuto - timedelta(days=1):
            aOut.append({"Keys": [f"CLOSE:{v['VPERIODCD']}:LAST"], "Kind": "CLOSE", "Due": dAuto,
                         "Text": f"Last day: {v['VLABEL']} will be closed automatically tomorrow morning.",
                         "Path": f"/closing?period={v['VPERIODCD']}"})
    for v in pDb[prd.sCOL_PERIODS].find({"VSTATUS": "CLOSED", "BAUTOCLOSE": "Y", "BAUTOACK": {"$ne": "Y"},
                                         "VPERIODCD": {"$gte": prd.oldest_open_code(pDb)}}):
        aOut.append({"Keys": [f"CLOSE:{v['VPERIODCD']}:AUTO"], "Kind": "CLOSE", "Due": wib_date(v["DEND"]),
                     "Text": f"{v['VLABEL']} was closed automatically; balances were not checked. "
                             "Open it to review, or reopen it to correct.",
                     "Path": f"/closing?period={v['VPERIODCD']}"})
    return aOut


def digest(pDb, pUser: dict, pToday: date | None = None, pIncludeSent: bool = False) -> list[dict]:
    """Item yang akan masuk email user hari ini. Item yang sudah pernah dikirim dibuang (kecuali pIncludeSent)."""
    dToday = pToday or today_wib()
    aOff = _offsets(pDb)
    iMe = pUser["IUSERID"]
    aItems = bills(pDb, iMe, dToday, aOff) + cards(pDb, iMe, dToday, aOff) + recurring(pDb, iMe, dToday)
    for x in closing(pDb, dToday):
        aItems.append(dict(x, Keys=[f"{k}:U{iMe}" for k in x["Keys"]]))
    for x in aItems:
        if not x["Kind"] == "CLOSE":
            x["Keys"] = [f"{k}:U{iMe}" for k in x["Keys"]]
    vSent = sent_keys(pDb, [k for x in aItems for k in x["Keys"]])
    for x in aItems:
        x["Sent"] = all(k in vSent for k in x["Keys"])
    return aItems if pIncludeSent else [x for x in aItems if not x["Sent"]]

