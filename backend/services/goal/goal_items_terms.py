# =========================
# GOAL ITEMS - jadwal bayar (termin) per item: hitung & simpan
# Dipecah dari goal_items.py (< 350 baris per file)
# =========================
from datetime import date
from decimal import Decimal
from core.audit import write_audit
from core.money import dZERO, out, to_d128, to_dec
from core.timeutil import now_utc
from services.transaction.txn_common import TxnError
from services.goal.goal_items import _money, _node, sCOL_I


# =========================
# JADWAL BAYAR (termin) - item / pos tanpa rincian
# ATERMS: [{VNAME, VMODE: RP|PCT|REST, NVAL, DDUE}] ; termin terakhir selalu REST (= sisa dari dasar)
# Dasar = harga deal; kalau belum ada, anggaran. Pembayaran dibagikan ke termin dari yang paling awal (urutan termin).
# =========================
nMAX_TERMS = 12


def set_terms(pDb, pUser: dict, pItemId: int, pTerms: list) -> None:
    vN, _ = _node(pDb, pUser, pItemId)
    if pDb[sCOL_I].count_documents({"IPARENTID": pItemId}):
        raise TxnError(409, "Payment schedules are set on items (or a pos without contents)")
    aIn = list(pTerms or [])
    if not aIn:
        pDb[sCOL_I].update_one({"IITEMID": pItemId}, {"$set": {"ATERMS": [], "DUPDATED": now_utc()}})
        write_audit(pDb, pUser["IUSERID"], "GOAL_TERMS_CLEARED", "GOAL", vN["IGOALID"], {"Item": pItemId})
        return
    if len(aIn) > nMAX_TERMS:
        raise TxnError(422, f"At most {nMAX_TERMS} installments")
    aOut = []
    for i, t in enumerate(aIn):
        t = t if isinstance(t, dict) else {}
        sName = " ".join(str(t.get("name") or "").split())[:60]
        if not sName:
            raise TxnError(422, "Give every installment a name")
        try:
            sDue = date.fromisoformat(str(t.get("due") or "")[:10]).isoformat()
        except ValueError:
            raise TxnError(422, f"Choose the due date of '{sName}'") from None
        bLast = i == len(aIn) - 1
        sMode = "REST" if bLast else str(t.get("mode") or "RP").upper()
        nVal = None
        if sMode == "PCT":
            try:
                dV = Decimal(str(t.get("value")).replace(",", "."))
            except (ArithmeticError, ValueError):
                dV = Decimal(-1)
            if not Decimal(0) < dV <= 100:
                raise TxnError(422, f"'{sName}': percent must be 1-100")
            nVal = to_d128(dV)
        elif sMode == "RP":
            dV = _money(t.get("value"), sName, False)
            if dV <= 0:
                raise TxnError(422, f"'{sName}': amount must be greater than 0")
            nVal = to_d128(dV)
        elif sMode != "REST":
            raise TxnError(422, "Installment type must be Rp or %")
        aOut.append({"VNAME": sName, "VMODE": sMode, "NVAL": nVal, "DDUE": sDue})
    pDb[sCOL_I].update_one({"IITEMID": pItemId}, {"$set": {"ATERMS": aOut, "DUPDATED": now_utc(),
                                                          "IUPDBY": pUser["IUSERID"]}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_TERMS_SET", "GOAL", vN["IGOALID"], {"Item": pItemId, "Terms": len(aOut)})


def calc_terms(aTerms: list, dBase: Decimal, dPaid: Decimal, dToday) -> tuple[list[dict], bool]:
    aOut, dFixed = [], dZERO
    for t in aTerms:
        if t["VMODE"] == "PCT":
            d = (dBase * to_dec(t["NVAL"]) / 100).quantize(Decimal("1"))
        elif t["VMODE"] == "RP":
            d = to_dec(t["NVAL"])
        else:
            d = None
        if d is not None:
            dFixed += d
        aOut.append([t, d])
    bOver = dFixed > dBase
    for r in aOut:
        if r[1] is None:
            r[1] = max(dZERO, dBase - dFixed)
    dLeft = max(dZERO, dPaid)
    aRes = []
    for i, (t, d) in enumerate(aOut):
        dP = min(dLeft, d)
        dLeft -= dP
        sDue = t["DDUE"]
        bPaid = d > 0 and dP >= d
        nDays = (date.fromisoformat(sDue) - dToday).days
        aRes.append({"No": i + 1, "Name": t["VNAME"], "Mode": t["VMODE"],
                     "Value": out(to_dec(t["NVAL"])) if t.get("NVAL") is not None else None,
                     "Amount": out(d), "Due": sDue, "Paid": out(dP), "Remaining": out(d - dP),
                     "Status": "Paid" if bPaid else "Partial" if dP > 0 else "None",
                     "Late": not bPaid and d > 0 and nDays < 0, "DaysLeft": nDays})
    return aRes, bOver
