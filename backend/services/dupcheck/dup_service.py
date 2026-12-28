# =========================
# CEK DOBEL ANTAR MENU: Installments (cicilan), Transaksi berulang, goal berulang.
# Satu kewajiban yang dicatat di dua menu membuat batas belanja turun dua kali, saldo berkurang dua kali,
# dan PayLater Advisor / dana darurat salah. Ini hanya PERINGATAN (pengguna tetap boleh menyimpan).
# Dianggap mirip bila: nama berbagi kata penting (>= 4 huruf, bukan kata umum), ATAU
# nominal hampir sama (selisih <= 5%) dan tanggal jatuh temponya sama (bila keduanya punya tanggal).
# =========================
import re
from decimal import Decimal

from core.money import out, to_dec
from services.recurring.recurring_template import describe

aSTOP = {"cicilan", "bayar", "tagihan", "bulanan", "biaya", "untuk", "dari", "tiap", "bulan", "monthly", "payment",
         "installment", "bill", "fee", "pay"}
dTOL = Decimal("0.05")


def _words(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", str(s or "").lower()) if len(w) >= 4 and w not in aSTOP}


def _near(a: Decimal, b: Decimal) -> bool:
    return a > 0 and b > 0 and abs(a - b) <= max(a, b) * dTOL


def _candidates(pDb, pUser: dict) -> list[dict]:
    iMe = pUser["IUSERID"]
    aOut = []
    vW = {v["IWALLETID"]: v for v in pDb["MYFFAFIN_MSTWALLETS"].find({}, {"IWALLETID": 1, "VWALLETNM": 1})}
    vC = {v["ICATID"]: v for v in pDb["MYFFAFIN_MSTCATEGRS"].find({}, {"ICATID": 1, "VCATNM": 1})}
    for r in pDb["MYFFAFIN_MSTRECURS"].find({"IUSERID": iMe, "BACTIVE": "Y", "VTRANSTYPE": "EXPENSE"}):
        aOut.append({"Kind": "RECUR", "Id": r["IRECURID"], "Name": describe(pDb, r, vW, vC),
                     "Amount": to_dec(r["MAMOUNT"]), "Day": r["IDAYOFMO"], "Every": int(r.get("IEVERYM") or 1)})
    for c in pDb["MYFFAFIN_MSTINSTALLS"].find({"IUSERID": iMe, "VSTATUS": "ACTIVE"}):
        aOut.append({"Kind": "INSTALL", "Id": c["IINSTLID"], "Name": c["VPROVIDER"],
                     "Amount": to_dec(c["MBASEAMT"]), "Day": c["IDUEDAY"], "Every": 1})
    for g in pDb["MYFFAFIN_MSTGOALS"].find({"VSTATUS": "ACTIVE", "IREPEATM": {"$gte": 1},
                                           "$or": [{"VSCOPE": "JOINT"}, {"IOWNERID": iMe}]}):
        aOut.append({"Kind": "GOAL", "Id": g["IGOALID"], "Name": g["VGOALNM"], "Amount": to_dec(g["MTARGET"]),
                     "Day": None, "Every": int(g["IREPEATM"])})
    return aOut


def check(pDb, pUser: dict, pIn: dict) -> dict:
    sKind = str(pIn.get("kind") or "").upper()
    iSelf = int(pIn.get("excludeId") or 0)
    aWords = _words(pIn.get("name"))
    try:
        dAmt = to_dec(pIn.get("amount") or 0)
    except Exception:  # noqa: BLE001 - nominal belum valid: cek nama saja
        dAmt = Decimal(0)
    nDay = int(pIn.get("day") or 0) or None
    aHits = []
    for c in _candidates(pDb, pUser):
        if c["Kind"] == sKind:
            continue  # hanya antar menu yang berbeda
        bName = bool(aWords & _words(c["Name"]))
        bAmt = _near(dAmt, c["Amount"]) and (nDay is None or c["Day"] is None or nDay == c["Day"])
        if bName or bAmt:
            aHits.append({"Kind": c["Kind"], "Id": c["Id"], "Name": c["Name"], "Amount": out(c["Amount"]),
                          "Day": c["Day"], "Every": c["Every"], "By": "NAME" if bName else "AMOUNT"})
    if sKind and iSelf:
        aHits = [h for h in aHits if not (h["Kind"] == sKind and h["Id"] == iSelf)]
    return {"Matches": aHits[:5]}
