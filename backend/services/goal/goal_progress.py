# =========================
# PROGRES GOAL BER-POS (rumus baru, Des 2026)
# Pembayaran item goal = progres goal, dari mana pun uangnya (tabungan goal ATAU rekening bulanan).
# - Sisa yang harus dikumpulkan = Σ sisa bayar item − saldo tabungan goal
# - Kebutuhan awal periode = (sisa bayar + dibayar periode ini) − (saldo − mutasi tabungan periode ini)
#   (jadi angka "wajib setor bulan ini" tidak berubah-ubah selama periode berjalan)
# - Terkumpul = saldo tabungan + semua yang sudah dibayar ke item
# - Dibayar langsung periode ini (per orang) = pembayaran item dari uang bulanan (bukan GOALSPEND) di periode ini;
#   dihitung sebagai "sudah disetor" untuk target setor bulan ini.
# Goal tanpa pos memakai rumus lama (target − saldo).
# =========================
from decimal import Decimal

from core.money import dZERO, to_dec
from core.reqcache import cached


def item_state(pDb, pGoals: list[dict], pCurCode: str) -> dict:
    """{IGOALID: {Remaining, Paid, PaidPeriod, Direct: {IUSERID: Rp}}} untuk goal yang punya pos."""
    from services.goal.goal_items import _payments, item_budget_totals, tree

    aIds = [g["IGOALID"] for g in pGoals]
    vTot = item_budget_totals(pDb, aIds)
    aItem = [g for g in pGoals if g["IGOALID"] in vTot]
    if not aItem:
        return {}

    def calc():
        vOut = {}
        vUsers = {u["IUSERID"]: u for u in pDb["MYFFAFIN_MSTUSERS"].find({"IUSERID": {"$in": list({g["IOWNERID"] for g in aItem})}})}
        vGoalOf = {n["IITEMID"]: n["IGOALID"] for n in pDb["MYFFAFIN_MSTGOALITEMS"].find(
            {"IGOALID": {"$in": [g["IGOALID"] for g in aItem]}}, {"IITEMID": 1, "IGOALID": 1})}
        for g in aItem:
            vSum = tree(pDb, vUsers[g["IOWNERID"]], g["IGOALID"])["Summary"]
            vOut[g["IGOALID"]] = {"Remaining": to_dec(vSum["Remaining"]), "Paid": to_dec(vSum["Paid"]),
                                  "PaidPeriod": dZERO, "Direct": {}}
        for p in _payments(pDb, list(vOut)):
            if p["Period"] != pCurCode:
                continue
            iG = vGoalOf[p["Item"]]
            v = vOut[iG]
            v["PaidPeriod"] += p["Amount"]
            if p["FromGoal"]:
                continue  # dari tabungan goal: sudah tercatat sebagai setoran saat disetor
            for k, d in (p["Shares"].items() if p["Kind"] == "SPLIT" else ((str(p["User"]), p["Amount"]),)):
                v["Direct"][int(k)] = v["Direct"].get(int(k), dZERO) + d
        return vOut
    return cached(("gprog", tuple(sorted(g["IGOALID"] for g in aItem)), pCurCode), calc)


def left_now(pTarget: Decimal, pBal: Decimal, pSt: dict | None) -> Decimal:
    """Yang masih harus dikumpulkan sekarang."""
    if pSt is None:
        return max(dZERO, pTarget - pBal)
    return max(dZERO, pSt["Remaining"] - pBal)


def left_start(pTarget: Decimal, pBal: Decimal, pNet: Decimal, pSt: dict | None) -> Decimal:
    """Yang harus dikumpulkan dihitung dari awal periode berjalan."""
    if pSt is None:
        return max(dZERO, pTarget - (pBal - pNet))
    return max(dZERO, pSt["Remaining"] + pSt["PaidPeriod"] - (pBal - pNet))


def collected(pBal: Decimal, pSt: dict | None) -> Decimal:
    return pBal if pSt is None else pBal + pSt["Paid"]


def direct_of(pSt: dict | None, pUserId: int) -> Decimal:
    return dZERO if pSt is None else pSt["Direct"].get(pUserId, dZERO)
