# =========================
# SETOR KE BEBERAPA GOAL SEKALIGUS (dibagi otomatis menurut urgensi)
# Kelompok:
#   urgent  : goal dengan deadline (kebutuhan bulan ini = bagian saya dari sisa target ÷ sisa bulan, dihitung dari
#             saldo awal periode, dikurangi yang sudah saya setor periode ini) DAN Dana Darurat yang belum
#             mencapai targetnya (dianggap ber-deadline 12 bulan)
#   relaxed : goal tanpa deadline (santai)
# Pembagian (default 70/30, persentase bisa diubah tiap kali):
#   1) porsi urgent dibagi sebanding kebutuhan bulan ini, maksimal sebesar kebutuhannya
#   2) sisanya (porsi relaxed + kelebihan urgent) dibagi ke goal santai sebanding sisa targetnya
#   3) jika masih sisa (mis. tidak ada goal santai), dibagi ke goal urgent di atas kebutuhannya s.d. sisa target
#   4) yang tetap tidak tertampung = Unallocated (tetap di dompet)
# Hasilnya hanya usulan; user boleh mengubah nominal per goal sebelum menyimpan.
# =========================
from datetime import date
from decimal import ROUND_FLOOR, Decimal

from core.money import MoneyError, dZERO, out, parse_amount, to_dec
from core.timeutil import today_wib
from services.goal import goal_move as gm
from services.goal.goal_service import goal_balances, share_of
from services.period import period_service as prd
from services.transaction.txn_common import TxnError
from services.wallet.wallet_service import reserved_by_wallet, wallet_balances

sCOL_G = "MYFFAFIN_MSTGOALS"
sCOL_X = "MYFFAFIN_TXNGOALTRXS"
nEF_MONTHS = 12  # Dana Darurat yang belum penuh diperlakukan seperti punya deadline 12 bulan


def _my_goals(pDb, pUserId: int) -> list[dict]:
    return [g for g in pDb[sCOL_G].find({"VSTATUS": "ACTIVE"})
            if g["IOWNERID"] == pUserId or (g["VSCOPE"] == "JOINT"
                                             and any(s["IUSERID"] == pUserId for s in g.get("ASHARES") or []))]


def goal_rows(pDb, pUserId: int, pCurCode: str) -> list[dict]:
    """Goal yang masih bisa diisi + kelompok, kebutuhan bulan ini (bagian saya) dan sisa target."""
    aGoals = _my_goals(pDb, pUserId)
    vBal = goal_balances(pDb, [g["IGOALID"] for g in aGoals])
    vNet, vMine = {}, {}
    for x in pDb[sCOL_X].find({"IGOALID": {"$in": [g["IGOALID"] for g in aGoals]}, "VSTATUS": "ACTIVE",
                               "VPERIODCD": pCurCode, "BHISTORIC": {"$ne": "Y"}}):
        dSigned = to_dec(x["MAMOUNT"]) * (1 if x["VDIRECTION"] == "IN" else -1)
        vNet[x["IGOALID"]] = vNet.get(x["IGOALID"], dZERO) + dSigned
        if x["VDIRECTION"] == "IN" and x.get("IUSERID") == pUserId:
            vMine[x["IGOALID"]] = vMine.get(x["IGOALID"], dZERO) + to_dec(x["MAMOUNT"])
    from services.goal.goal_items import effective_target
    from services.goal.goal_progress import direct_of, item_state, left_now, left_start
    vSt = item_state(pDb, aGoals, pCurCode)
    aOut = []
    for g in aGoals:
        iId = g["IGOALID"]
        dTarget, dBal = effective_target(pDb, g), vBal.get(iId, dZERO)
        dRemain = left_now(dTarget, dBal, vSt.get(iId))
        if dRemain <= 0:
            continue
        dShare = share_of(g, pUserId)
        dStartLeft = left_start(dTarget, dBal, vNet.get(iId, dZERO), vSt.get(iId))
        vMine[iId] = vMine.get(iId, dZERO) + direct_of(vSt.get(iId), pUserId)
        if g.get("VDEADPRD"):
            nLeft = max(1, prd.code_diff(g["VDEADPRD"], pCurCode) + 1)
        elif g.get("BEMERGENCY") == "Y":
            nLeft = nEF_MONTHS
        else:
            nLeft = None
        dNeed = max(dZERO, dStartLeft / nLeft * dShare - vMine.get(iId, dZERO)) if nLeft else dZERO
        aOut.append({"GoalId": iId, "Name": g["VGOALNM"], "Group": "urgent" if nLeft else "relaxed",
                     "Deadline": g.get("VDEADPRD"), "Emergency": g.get("BEMERGENCY") == "Y",
                     "Need": dNeed.quantize(Decimal(1), ROUND_FLOOR), "Remaining": dRemain})
    return aOut


def _spread(aRows: list[dict], dPot: Decimal, sWeight: str, sCap: str, vGot: dict) -> Decimal:
    """Bagi dPot sebanding sWeight, tiap goal maksimal sCap − yang sudah didapat. Kembalikan sisa yang tak tertampung."""
    for _ in range(5):  # beberapa putaran agar kelebihan goal yang sudah penuh pindah ke goal lain
        aOpen = [r for r in aRows if r[sCap] - vGot[r["GoalId"]] > 0 and r[sWeight] > 0]
        dW = sum((r[sWeight] for r in aOpen), dZERO)
        if dPot <= 0 or dW <= 0:
            break
        dUsed = dZERO
        for r in aOpen:
            dGive = min(dPot * r[sWeight] / dW, r[sCap] - vGot[r["GoalId"]])
            vGot[r["GoalId"]] += dGive
            dUsed += dGive
        dPot -= dUsed
    return dPot


def allocate(pDb, pUser: dict, pAmount, pUrgentPct) -> dict:
    sCur = prd.current_period(pDb)["VPERIODCD"]
    try:
        dAmount = parse_amount(pAmount, "Amount")
        nPct = int(pUrgentPct if pUrgentPct not in (None, "") else 70)
    except (MoneyError, TypeError, ValueError):
        raise TxnError(422, "Amount and urgent % must be numbers") from None
    if not 0 <= nPct <= 100:
        raise TxnError(422, "Urgent % must be 0-100")
    aRows = goal_rows(pDb, pUser["IUSERID"], sCur)
    aUrg = [r for r in aRows if r["Group"] == "urgent"]
    aRel = [r for r in aRows if r["Group"] == "relaxed"]
    vGot = {r["GoalId"]: dZERO for r in aRows}
    dPot = max(dZERO, dAmount)
    dUrg = dPot * nPct / 100
    dLeft = _spread(aUrg, dUrg, "Need", "Need", vGot) + (dPot - dUrg)  # 1) kebutuhan bulan ini
    dLeft = _spread(aRel, dLeft, "Remaining", "Remaining", vGot)       # 2) goal santai
    dLeft = _spread(aUrg, dLeft, "Remaining", "Remaining", vGot)       # 3) di atas kebutuhan
    # Bulatkan ke rupiah penuh; selisih pembulatan ke goal dengan nominal terbesar (selama masih muat)
    vInt = {k: v.quantize(Decimal(1), ROUND_FLOOR) for k, v in vGot.items()}
    dGap = (dPot - dLeft).quantize(Decimal(1), ROUND_FLOOR) - sum(vInt.values(), dZERO)
    if dGap > 0 and vInt:
        iBig = max(vInt, key=lambda k: vInt[k])
        vRem = {r["GoalId"]: r["Remaining"] for r in aRows}
        vInt[iBig] = min(vRem[iBig], vInt[iBig] + dGap)
    dGiven = sum(vInt.values(), dZERO)
    return {
        "Amount": out(dPot), "UrgentPct": nPct, "Unallocated": out(dPot - dGiven),
        "Rows": [{**{k: v for k, v in r.items() if k not in ("Need", "Remaining")}, "Need": out(r["Need"]),
                  "Remaining": out(r["Remaining"]), "Amount": out(vInt[r["GoalId"]])} for r in aRows],
        "Wallets": _wallets(pDb, pUser),
    }


def _wallets(pDb, pUser: dict) -> list[dict]:
    aW = list(pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUser["IUSERID"], "VSTATUS": "ACTIVE",
                                               "VWALLETTYP": {"$ne": "CREDIT"}}))
    vBal = wallet_balances(pDb, aW)
    vRes = reserved_by_wallet(pDb, [w["IWALLETID"] for w in aW])
    return [{"WalletId": w["IWALLETID"], "Name": w["VWALLETNM"], "Type": w["VWALLETTYP"],
             "Balance": out(vBal[w["IWALLETID"]]), "Free": out(vBal[w["IWALLETID"]] - vRes[w["IWALLETID"]])}
            for w in aW]


def deposit_many(pDb, pUser: dict, pItems: list[dict], pFromWalletId, pToWalletId, pNote: str | None = None,
                 pDate: date | None = None) -> dict:
    """Setor ke beberapa goal (satu entri per goal). Total dicek dulu terhadap saldo bebas dompet asal."""
    aItems = []
    for it in pItems or []:
        try:
            dAmt = parse_amount(it.get("amount") or 0, "Amount")
        except MoneyError as vErr:
            raise TxnError(422, str(vErr)) from None
        if dAmt > 0:
            aItems.append((int(it.get("goalId") or 0), dAmt))
    if not aItems:
        raise TxnError(422, "Enter an amount for at least one goal")
    vFrom = pDb["MYFFAFIN_MSTWALLETS"].find_one({"IWALLETID": int(pFromWalletId or 0)})
    if not vFrom or vFrom["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(422, "Choose the wallet the money comes from")
    dTotal = sum((d for _, d in aItems), dZERO)
    dFree = gm.free_balance(pDb, vFrom)
    if dTotal > dFree:
        raise TxnError(422, f"{vFrom['VWALLETNM']} only has Rp {out(max(dFree, dZERO)):,} free. "
                            "Lower the amounts or choose another wallet.".replace(",", "."))
    vAllowed = {g["IGOALID"] for g in _my_goals(pDb, pUser["IUSERID"])}
    if any(i not in vAllowed for i, _ in aItems):
        raise TxnError(403, "One of the goals is not yours or not active")
    sDate = (pDate or today_wib()).isoformat()
    for iGoal, dAmt in aItems:
        gm.move(pDb, pUser, iGoal, "IN", {"walletId": vFrom["IWALLETID"], "toWalletId": pToWalletId,
                                           "amount": str(dAmt), "date": sDate, "note": pNote})
    return {"Goals": len(aItems), "Total": out(dTotal)}
