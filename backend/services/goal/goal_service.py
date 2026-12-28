# =========================
# SAVINGS GOALS (BRD 6.7, Formula B.1, H.1-H.6) - goal & perhitungan
# - PERSONAL: hanya pemilik yang bisa mengubah; pasangan read-only
# - JOINT: keduanya bisa mengubah, setor & tarik; porsi target per orang (ASHARES, total 100%)
# - Saldo goal = Σ setoran (IN) − Σ penarikan (OUT), termasuk setoran awal historis
# =========================
from datetime import date
from decimal import Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services.period import period_service as prd
from services.transaction.txn_common import TxnError, clean_note, partner_of
from services.wallet.wallet_service import reserved_by_wallet, wallet_balances

sCOL_G = "MYFFAFIN_MSTGOALS"
sCOL_X = "MYFFAFIN_TXNGOALTRXS"


def goal_balances(pDb, pGoalIds: list[int]) -> dict:
    vBal = {i: dZERO for i in pGoalIds}
    for v in pDb[sCOL_X].find({"IGOALID": {"$in": pGoalIds}, "VSTATUS": "ACTIVE"}):
        vBal[v["IGOALID"]] += to_dec(v["MAMOUNT"]) * (1 if v["VDIRECTION"] == "IN" else -1)
    return vBal


def share_of(pGoal: dict, pUserId: int) -> Decimal:
    if pGoal["VSCOPE"] == "PERSONAL":
        return Decimal(1) if pGoal["IOWNERID"] == pUserId else dZERO
    return next((to_dec(s["NSHAREPCT"]) for s in pGoal.get("ASHARES") or [] if s["IUSERID"] == pUserId), dZERO)


def _target(pDb, pGoal: dict) -> Decimal:
    """Target hitung tabungan: total anggaran pos (goal ber-pos) atau target awal."""
    from services.goal.goal_items import effective_target
    return effective_target(pDb, pGoal)


def can_edit(pGoal: dict, pUserId: int) -> bool:
    return pGoal["VSCOPE"] == "JOINT" or pGoal["IOWNERID"] == pUserId


def assert_can_edit(pGoal: dict | None, pUser: dict) -> dict:
    if not pGoal:
        raise TxnError(404, "Goal not found")
    if not can_edit(pGoal, pUser["IUSERID"]):
        raise TxnError(403, "This is your partner's personal goal (view only)")
    return pGoal


# =========================
# BUAT / UBAH / STATUS
# =========================
def _event_date(pIn: dict, pOld: str | None) -> str | None:
    """Hari-H (tanggal acara, opsional) YYYY-MM-DD. Tanggal lampau hanya ditolak kalau baru diubah."""
    sEv = str(pIn.get("eventDate") or "").strip() or None
    if not sEv:
        return None
    try:
        dEv = date.fromisoformat(sEv)
    except ValueError:
        raise TxnError(422, "Event date is invalid (YYYY-MM-DD)") from None
    if sEv != pOld and dEv < today_wib():
        raise TxnError(422, "Event date cannot be in the past")
    return dEv.isoformat()


def _clean(pDb, pUser: dict, pIn: dict, pOld: dict | None = None) -> dict:
    sName = " ".join(str(pIn.get("name") or "").split())
    if not 1 <= len(sName) <= 50:
        raise TxnError(422, "Goal name must be 1-50 characters")
    sScope = str(pIn.get("scope") or "PERSONAL").upper()
    if sScope not in ("PERSONAL", "JOINT"):
        raise TxnError(422, "Scope must be PERSONAL or JOINT")
    try:
        dTarget = parse_amount(pIn.get("target"), "Target")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dTarget <= 0:
        raise TxnError(422, "Target must be greater than 0")
    sDead = str(pIn.get("deadline") or "") or None
    if sDead:
        try:
            nY, nM = int(sDead[:4]), int(sDead[5:7])
            bOk = len(sDead) == 7 and sDead[4] == "-" and 1 <= nM <= 12 and nY > 2000
        except ValueError:
            bOk = False
        if not bOk:  # bukan assert: assert hilang bila Python dijalankan dengan -O
            raise TxnError(422, "Deadline is invalid (YYYY-MM)")
        if sDead < prd.current_period(pDb)["VPERIODCD"]:
            raise TxnError(422, "Deadline cannot be in the past")

    try:
        nRepeat = int(pIn.get("repeatMonths") or 0)
    except (TypeError, ValueError):
        nRepeat = -1
    if not 0 <= nRepeat <= 12:
        raise TxnError(422, "Repeat every must be 1-12 months")
    if nRepeat and not sDead:
        raise TxnError(422, "A repeating goal needs a deadline (the first due month)")
    if nRepeat and (pIn.get("eventDate") or pIn.get("emergency")):
        raise TxnError(422, "A repeating goal can't have an event day or be an emergency fund")
    if nRepeat and pOld and pDb["MYFFAFIN_MSTGOALITEMS"].find_one({"IGOALID": pOld["IGOALID"]}, {"_id": 1}):
        raise TxnError(409, "This goal already has cost items. Create a new goal for a repeating bill.")

    aShares = None
    if sScope == "JOINT":
        vPartner = partner_of(pDb, pUser)
        if not vPartner:
            raise TxnError(409, "A joint goal needs a partner account")
        try:
            nMine = int(pIn.get("mySharePct") if pIn.get("mySharePct") not in (None, "") else 50)
        except (TypeError, ValueError):
            nMine = -1
        if not 1 <= nMine <= 99:
            raise TxnError(422, "Each person's share must be 1-99%. Use a personal goal if only one person saves.")
        aShares = [{"IUSERID": pUser["IUSERID"], "NSHAREPCT": to_d128(Decimal(nMine) / 100)},
                   {"IUSERID": vPartner["IUSERID"], "NSHAREPCT": to_d128(Decimal(100 - nMine) / 100)}]
    return {"VGOALNM": sName, "VSCOPE": sScope, "MTARGET": to_d128(dTarget), "VDEADPRD": sDead,
            "ASHARES": aShares, "BEMERGENCY": "Y" if pIn.get("emergency") else "N",
            "VNOTE": clean_note(pIn.get("note")), "IREPEATM": nRepeat or None,
            "BMUSTPAY": "Y" if nRepeat and pIn.get("mustPay") else "N",
            "VEVENTDT": _event_date(pIn, (pOld or {}).get("VEVENTDT"))}


def create_goal(pDb, pUser: dict, pIn: dict) -> dict:
    vFields = _clean(pDb, pUser, pIn)
    vG = prd.get_global_config(pDb)
    dInit = dZERO
    if pIn.get("initialBalance") not in (None, "", "0", 0):
        if vG.get("BSETUPDONE") == "Y":
            raise TxnError(409, "Initial balance is only for Initial Setup. Use Deposit instead.")
        if not vG.get("DGOLIVE"):
            raise TxnError(409, "Set the start date first (Users & Settings → Initial Setup)")
        try:
            dInit = parse_amount(pIn["initialBalance"], "Current balance")
        except MoneyError as vErr:
            raise TxnError(422, str(vErr)) from None
        vHold = pDb["MYFFAFIN_MSTWALLETS"].find_one({"IWALLETID": int(pIn.get("initialWalletId") or 0)})
        if dInit > 0 and (not vHold or vHold["IUSERID"] != pUser["IUSERID"] or vHold["VSTATUS"] != "ACTIVE"
                          or vHold["VWALLETTYP"] == "CREDIT"):
            raise TxnError(422, "Choose the wallet where this saved money is kept")
        if dInit > 0:
            iH = vHold["IWALLETID"]
            dFree = wallet_balances(pDb, [vHold])[iH] - reserved_by_wallet(pDb, [iH])[iH]
            if dInit > dFree:
                sFree = f"{out(max(dZERO, dFree)):,}".replace(",", ".")
                raise TxnError(422, f"{vHold['VWALLETNM']} only has Rp {sFree} not yet kept for other goals. "
                                    "Check the wallet's initial balance first.")

    dNow = now_utc()
    iGoalId = next_seq(pDb, "SE_MSTGOALS")
    pDb[sCOL_G].insert_one(dict(vFields, IGOALID=iGoalId, IOWNERID=pUser["IUSERID"], VSTATUS="ACTIVE",
                                DCREATED=dNow, DUPDATED=dNow))
    if dInit > 0:
        # Saldo sebelum go-live: setoran historis, tidak mengurangi dompet (BRD 6.10 langkah 5)
        dGoLive = wib_date(vG["DGOLIVE"])
        pDb[sCOL_X].insert_one({
            "IGLTRXID": next_seq(pDb, "SE_TXNGOALTRXS"), "IGOALID": iGoalId, "IUSERID": pUser["IUSERID"],
            "IWALLETID": None, "IHOLDWLT": vHold["IWALLETID"], "VOUTMODE": None, "ITRANSID": None,
            "VDIRECTION": "IN", "MAMOUNT": to_d128(dInit), "DTRXDATE": wib_start(dGoLive),
            "VPERIODCD": prd.ensure_period(pDb, dGoLive)["VPERIODCD"], "VNOTE": "Balance before the start date",
            "BHISTORIC": "Y", "VSTATUS": "ACTIVE", "VVOIDRSN": None, "DCREATED": dNow, "DUPDATED": dNow})
    write_audit(pDb, pUser["IUSERID"], "GOAL_CREATED", "GOAL", iGoalId,
                {"Name": vFields["VGOALNM"], "Scope": vFields["VSCOPE"], "Initial": str(dInit)})
    return {"GoalId": iGoalId}


def update_goal(pDb, pUser: dict, pGoalId: int, pIn: dict) -> None:
    vGoal = assert_can_edit(pDb[sCOL_G].find_one({"IGOALID": pGoalId}), pUser)
    if vGoal["VSTATUS"] == "CANCELLED":
        raise TxnError(409, "This goal is cancelled. Reactivate it first.")
    vFields = _clean(pDb, pUser, pIn, vGoal)
    if vFields["VSCOPE"] != vGoal["VSCOPE"]:
        raise TxnError(409, "Scope (personal / joint) cannot be changed. Create a new goal instead.")
    pDb[sCOL_G].update_one({"IGOALID": pGoalId}, {"$set": dict(vFields, DUPDATED=now_utc())})
    write_audit(pDb, pUser["IUSERID"], "GOAL_UPDATED", "GOAL", pGoalId, {"Target": str(pIn.get("target"))})


def set_event(pDb, pUser: dict, pGoalId: int, pEvent) -> None:
    """Ubah Hari-H saja (dari halaman detail goal)."""
    vGoal = assert_can_edit(pDb[sCOL_G].find_one({"IGOALID": pGoalId}), pUser)
    if vGoal["VSTATUS"] == "CANCELLED":
        raise TxnError(409, "This goal is cancelled. Reactivate it first.")
    if vGoal.get("IREPEATM") and pEvent:
        raise TxnError(422, "A repeating goal can't have an event day or be an emergency fund")
    sEv = _event_date({"eventDate": pEvent}, vGoal.get("VEVENTDT"))
    pDb[sCOL_G].update_one({"IGOALID": pGoalId}, {"$set": {"VEVENTDT": sEv, "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_UPDATED", "GOAL", pGoalId, {"EventDate": sEv})


def set_status(pDb, pUser: dict, pGoalId: int, pStatus: str) -> None:
    vGoal = assert_can_edit(pDb[sCOL_G].find_one({"IGOALID": pGoalId}), pUser)
    sStatus = str(pStatus or "").upper()
    if sStatus not in ("ACTIVE", "DONE", "CANCELLED"):
        raise TxnError(422, "Status must be ACTIVE, DONE or CANCELLED")
    if sStatus == "CANCELLED":
        dBal = goal_balances(pDb, [pGoalId])[pGoalId]
        if dBal != 0:
            sRp = f"{out(dBal):,}".replace(",", ".")
            raise TxnError(409, f"Withdraw the remaining Rp {sRp} first, then cancel.")
    if vGoal.get("BARCHIVED") == "Y" and sStatus != "CANCELLED":
        raise TxnError(409, "This goal was cancelled more than 30 days ago and is archived. Create a new goal instead.")
    dNow = now_utc()
    # tanggal batal dipakai bersih-bersih otomatis (goal_cleanup: dihapus / diarsipkan setelah 30 hari)
    vSet = {"VSTATUS": sStatus, "DUPDATED": dNow, "DCANCELLED": dNow if sStatus == "CANCELLED" else None}
    pDb[sCOL_G].update_one({"IGOALID": pGoalId}, {"$set": vSet})
    write_audit(pDb, pUser["IUSERID"], f"GOAL_{sStatus}", "GOAL", pGoalId, {"From": vGoal["VSTATUS"]})


# =========================
# TAMPILAN + FORMULA H (kebutuhan per bulan)
# =========================
def _cleanup_on(pGoal: dict):
    if pGoal.get("VSTATUS") != "CANCELLED":
        return None
    from datetime import timedelta
    from core.timeutil import wib_date
    dCancel = pGoal.get("DCANCELLED") or pGoal.get("DUPDATED")
    return (wib_date(dCancel) + timedelta(days=30)).isoformat() if dCancel else None


def goal_view(pGoal: dict, pBal: Decimal, pUser: dict, pCurCode: str, pNames: dict,
              pPeriodNet: Decimal = dZERO, pMySaved: Decimal = dZERO, pHoldings: list | None = None) -> dict:
    from services.goal.goal_progress import collected, left_now, left_start
    dTarget = to_dec(pGoal["_TARGET"]) if pGoal.get("_TARGET") is not None else to_dec(pGoal["MTARGET"])
    vSt = pGoal.get("_ST")  # goal ber-pos: sisa bayar item & pembayaran (lihat goal_progress)
    nLeft = max(1, prd.code_diff(pGoal["VDEADPRD"], pCurCode) + 1) if pGoal.get("VDEADPRD") else None
    dNeed = (left_now(dTarget, pBal, vSt) / nLeft).quantize(Decimal("0.01")) if nLeft else None
    dColl = collected(pBal, vSt)
    dMyShare = share_of(pGoal, pUser["IUSERID"])
    # Saran setoran periode ini: dihitung dari saldo awal periode agar setoran bulan ini tidak menggeser target
    dMyDue = dSuggest = None
    if nLeft:
        dNeedStart = left_start(dTarget, pBal, pPeriodNet, vSt) / nLeft
        dMyDue = (dNeedStart * dMyShare).quantize(Decimal("0.01"))
        dSuggest = max(dZERO, dMyDue - pMySaved)
    return {
        "GoalId": pGoal["IGOALID"], "Name": pGoal["VGOALNM"], "Scope": pGoal["VSCOPE"],
        "Owner": pNames.get(pGoal["IOWNERID"]), "IsMine": pGoal["IOWNERID"] == pUser["IUSERID"],
        "Target": out(dTarget), "Balance": out(pBal), "HasItems": pGoal.get("_TARGET") is not None,
        "TargetStart": out(pGoal["MTARGET"]),
        "Pct": float(min(Decimal(100), (dColl / dTarget * 100).quantize(Decimal("0.1")))) if dTarget > 0 else 0,
        "Collected": out(dColl), "PaidItems": out(vSt["Paid"]) if vSt else None,
        "LeftToCollect": out(left_now(dTarget, pBal, vSt)),
        "Deadline": pGoal.get("VDEADPRD"), "MonthsLeft": nLeft, "EventDate": pGoal.get("VEVENTDT"),
        "NeedPerMonth": out(dNeed) if dNeed is not None else None,
        "MyNeedPerMonth": out((dNeed * dMyShare).quantize(Decimal("0.01"))) if dNeed is not None else None,
        "MySharePct": int(dMyShare * 100) if pGoal["VSCOPE"] == "JOINT" else None,
        "MyDueThisPeriod": out(dMyDue) if dMyDue is not None else None,
        "MySavedThisPeriod": out(pMySaved),  # termasuk bayar item langsung dari uang bulanan
        "MyPaidDirect": out(pGoal.get("_DIRECT") or dZERO),
        "SuggestedDeposit": out(dSuggest) if dSuggest is not None else None,
        "Shares": [{"Name": pNames.get(s["IUSERID"]), "Pct": int(to_dec(s["NSHAREPCT"]) * 100)}
                   for s in pGoal.get("ASHARES") or []],
        "Emergency": pGoal.get("BEMERGENCY") == "Y", "Note": pGoal.get("VNOTE"), "Status": pGoal["VSTATUS"],
        # dibatalkan: tanggal goal ini dibersihkan otomatis (dihapus / diarsipkan), lihat goal_cleanup
        "CleanupOn": _cleanup_on(pGoal),
        # goal berulang (premi per 3/6/12 bulan, dll.): tenggat maju otomatis, lihat goal_cycle
        "RepeatMonths": pGoal.get("IREPEATM"), "LastCycleUnpaid": pGoal.get("BLASTUNPAID") == "Y",
        "MustPay": pGoal.get("BMUSTPAY") == "Y",
        "LastCycle": pGoal.get("VLASTCYCLE"),
        "CanEdit": can_edit(pGoal, pUser["IUSERID"]),
        "Holdings": pHoldings or [],
    }


def min_save_this_period(pDb, pUserId: int, pCurCode: str, pExclude: set | None = None) -> Decimal:
    """Formula H.6 versi ringan (2 query): Σ bagian user dari kebutuhan goal aktif periode ini,
    dihitung dari saldo awal periode (sama dengan MyDueThisPeriod di goal_view)."""
    aGoals = [g for g in pDb[sCOL_G].find({"VSTATUS": "ACTIVE", "VDEADPRD": {"$ne": None}})
              if (g["VSCOPE"] == "JOINT" or g["IOWNERID"] == pUserId) and g["IGOALID"] not in (pExclude or set())]
    if not aGoals:
        return dZERO
    vBal, vNet = {}, {}
    for x in pDb[sCOL_X].find({"IGOALID": {"$in": [g["IGOALID"] for g in aGoals]}, "VSTATUS": "ACTIVE"},
                              {"IGOALID": 1, "VDIRECTION": 1, "MAMOUNT": 1, "VPERIODCD": 1, "BHISTORIC": 1}):
        dSigned = to_dec(x["MAMOUNT"]) * (1 if x["VDIRECTION"] == "IN" else -1)
        vBal[x["IGOALID"]] = vBal.get(x["IGOALID"], dZERO) + dSigned
        if x.get("VPERIODCD") == pCurCode and x.get("BHISTORIC") != "Y":
            vNet[x["IGOALID"]] = vNet.get(x["IGOALID"], dZERO) + dSigned
    from services.goal.goal_progress import item_state, left_start
    vSt = item_state(pDb, aGoals, pCurCode)
    dSum = dZERO
    for g in aGoals:
        nLeft = max(1, prd.code_diff(g["VDEADPRD"], pCurCode) + 1)
        dLeft = left_start(_target(pDb, g), vBal.get(g["IGOALID"], dZERO), vNet.get(g["IGOALID"], dZERO),
                           vSt.get(g["IGOALID"]))
        dSum += dLeft / nLeft * share_of(g, pUserId)
    return dSum


def goal_need_by_period(pDb, pUserId: int, pCurCode: str) -> tuple[Decimal, list]:
    """Untuk Advisor: kebutuhan goal periode berjalan (sama dengan Budgets) dan daftar (deadline, kebutuhan/bulan
    bagian user) untuk periode berikutnya. Kebutuhan ke depan = sisa target dibagi sisa bulan, berlaku s.d. deadline."""
    aGoals = [g for g in pDb[sCOL_G].find({"VSTATUS": "ACTIVE", "VDEADPRD": {"$ne": None}})
              if g["VSCOPE"] == "JOINT" or g["IOWNERID"] == pUserId]
    from services.goal.goal_progress import item_state, left_now
    vBal = goal_balances(pDb, [g["IGOALID"] for g in aGoals])
    vSt = item_state(pDb, aGoals, pCurCode)
    aAhead = []
    for g in aGoals:
        nLeft = max(1, prd.code_diff(g["VDEADPRD"], pCurCode) + 1)
        dNeed = left_now(_target(pDb, g), vBal[g["IGOALID"]], vSt.get(g["IGOALID"])) / nLeft * share_of(g, pUserId)
        if dNeed > 0:
            aAhead.append((g["VDEADPRD"], dNeed))
    return min_save_this_period(pDb, pUserId, pCurCode), aAhead
