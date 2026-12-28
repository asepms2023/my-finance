# =========================
# BUDGETS & EXPENSE CAP (BRD 6.6, Formula E) + SMART SAVINGS ANALYZER (Formula H.7-H.9)
# Rencana per user per periode di MYFFAFIN_TXNPLANS:
#   MEXPINCOME (Expected Income), MPLANTRF (Planned Partner Transfer, + terima / − kirim),
#   MSAVETGT + VSAVEOPT (CONSERV|RECOMM|AGGRESS|CUSTOM), ABUDGETS [{ICATID, MBUDGET}]
# Selama rencana belum disimpan, angka default dipakai untuk tampilan (tidak ditulis ke database).
# =========================
from datetime import timedelta
from decimal import ROUND_FLOOR, ROUND_HALF_UP, Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.reqcache import active as reqcache_active
from core.reqcache import cached
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date
from services.budget.plan_metrics import (
    average_surplus,
    go_live_code,
    goal_by_category,
    period_metrics,
    routine_by_category,
)
from services.installment.installment_common import debt_plan, debt_typical, outstanding
from services.period import period_service as prd
from services.transaction.txn_common import TxnError

sCOL_PLAN = "MYFFAFIN_TXNPLANS"
sCOL_R = "MYFFAFIN_MSTRECURS"
sCOL_W = "MYFFAFIN_MSTWALLETS"
sCOL_C = "MYFFAFIN_MSTCATEGRS"
vOPTIONS = {"CONSERV": Decimal("0.5"), "RECOMM": Decimal("0.6"), "AGGRESS": Decimal("0.8")}


# =========================
# DEFAULT RENCANA
# =========================
def _recurring_defaults(pDb, pUserId: int, pPeriod: dict) -> tuple[Decimal | None, Decimal]:
    """Income & partner transfer dari template recurring aktif yang berlaku di periode ini."""
    dStart, dEnd = wib_date(pPeriod["DSTART"]), wib_date(pPeriod["DEND"])
    vMyWallets = {w["IWALLETID"] for w in pDb[sCOL_W].find({"IUSERID": pUserId}, {"IWALLETID": 1})}
    dIncome, bHasIncome, dTrf = dZERO, False, dZERO
    for vR in pDb[sCOL_R].find({"BACTIVE": "Y"}):
        if wib_date(vR["DSTART"]) > dEnd or (vR.get("DEND") and wib_date(vR["DEND"]) < dStart):
            continue
        if int(vR.get("IEVERYM") or 1) > 1:  # tiap N bulan: hanya dihitung di periode jatuh temponya
            from services.recurring.recurring_item import _date_in_period  # noqa: PLC0415
            from services.recurring.recurring_template import is_due_month  # noqa: PLC0415
            dDue = _date_in_period(dStart, dEnd, vR["IDAYOFMO"])
            if not dDue or not is_due_month(vR, dDue):
                continue
        dAmt = to_dec(vR["MAMOUNT"])
        if vR["IUSERID"] == pUserId and vR["VTRANSTYPE"] == "INCOME":
            dIncome += dAmt
            bHasIncome = True
        elif vR["VTRANSTYPE"] == "TRANSFER" and vR.get("VTRFTYPE") == "PARTNER":
            if vR["IUSERID"] == pUserId:
                dTrf -= dAmt
            elif vR.get("ITOWLT") in vMyWallets:
                dTrf += dAmt
    return (dIncome if bHasIncome else None), dTrf


def _user_plans(pDb, pUserId: int) -> dict | None:
    """Semua rencana user (±12/tahun) dibaca SEKALI per request GET → {kode: dokumen}. Di luar GET → None."""
    if not reqcache_active():
        return None
    return cached(("plans", pUserId), lambda: {v["VPERIODCD"]: v for v in pDb[sCOL_PLAN].find({"IUSERID": pUserId})})


def _plan_doc(pDb, pUserId: int, pCode: str) -> dict | None:
    vAll = _user_plans(pDb, pUserId)
    if vAll is not None:
        return vAll.get(pCode)
    return pDb[sCOL_PLAN].find_one({"IUSERID": pUserId, "VPERIODCD": pCode})


def _last_saved_plan(pDb, pUserId: int, pCode: str) -> dict | None:
    """Rencana tersimpan TERAKHIR sebelum periode ini (bergulir, tidak hanya 1 periode ke belakang)."""
    vAll = _user_plans(pDb, pUserId)
    if vAll is not None:
        aPrev = [k for k in vAll if k < pCode]
        return vAll[max(aPrev)] if aPrev else None
    return pDb[sCOL_PLAN].find_one({"IUSERID": pUserId, "VPERIODCD": {"$lt": pCode}}, sort=[("VPERIODCD", -1)])


def partner_budget(pDb, pUserId: int, pCode: str) -> Decimal:
    """Budget transfer pasangan = rata-rata transfer bersih (+ terima / − kirim) 3 periode lengkap terakhir."""
    # periode depan memakai rata-rata yang sama dengan periode berjalan (3 periode lengkap terakhir)
    dAvg = average_surplus(pDb, pUserId, min(pCode, prd.current_period(pDb)["VPERIODCD"]))["AvgPartner"]
    return dAvg.quantize(Decimal(1), ROUND_HALF_UP) if dAvg is not None else dZERO  # dibulatkan ke rupiah


def plan_values(pDb, pUserId: int, pCode: str) -> dict:
    return dict(cached(("plan-values", pUserId, pCode), lambda: _plan_values(pDb, pUserId, pCode)))


def _plan_values(pDb, pUserId: int, pCode: str) -> dict:
    # Expected income = angka FLAT yang bergulir dari rencana tersimpan terakhir (diubah user saat gaji berubah).
    # Partner = otomatis rata-rata 3 periode (bukan input). Periode tertutup tidak ikut berubah (memakai snapshot).
    dPartner = partner_budget(pDb, pUserId, pCode)
    vDoc = _plan_doc(pDb, pUserId, pCode)
    if vDoc:
        return {"Saved": True, "ExpectedIncome": to_dec(vDoc.get("MEXPINCOME")),
                "PlannedPartner": dPartner,
                "SaveTarget": to_dec(vDoc["MSAVETGT"]) if vDoc.get("MSAVETGT") is not None else None,
                "SaveOption": vDoc.get("VSAVEOPT"),
                "Budgets": {b["ICATID"]: to_dec(b["MBUDGET"]) for b in vDoc.get("ABUDGETS") or []},
                "IncomeFrom": "plan",
                # sisa jatah belanja periode lalu yang dibawa ke periode ini (Move leftover)
                "CarryIn": to_dec(vDoc.get("MCARRYIN")), "LeftoverSaved": to_dec(vDoc.get("MLEFTSAVE"))}
    # Belum disimpan: lanjutkan rencana TERSIMPAN TERAKHIR (BRD F.4: target tabungan periode t dipakai ke depan).
    # Bergulir: kalau 1-2 periode terlewat tanpa Save plan, batas kategori/target/income tetap terbawa.
    vPrev = _last_saved_plan(pDb, pUserId, pCode)
    if vPrev:
        dInc, sFrom = to_dec(vPrev.get("MEXPINCOME")), "previous plan"
    else:
        # Belum pernah ada rencana: recurring income → income TETAP (Regular) periode lalu → kosong
        vP = prd.period_by_code(pDb, pCode)
        dRecInc = _recurring_defaults(pDb, pUserId, vP)[0] if vP else None
        if dRecInc is not None:
            dInc, sFrom = dRecInc, "recurring income"
        else:
            vAvg = average_surplus(pDb, pUserId, pCode)
            vLast = vAvg["Periods"][0] if vAvg["Periods"] and \
                vAvg["Periods"][0]["Period"] == prd.add_months(pCode, -1) else None
            dInc, sFrom = (vLast["IncomeRegular"], "last period") if vLast else (dZERO, "none")
    if vPrev:
        return {"Saved": False, "ExpectedIncome": dInc, "PlannedPartner": dPartner,
                "SaveTarget": to_dec(vPrev["MSAVETGT"]) if vPrev.get("MSAVETGT") is not None else None,
                "SaveOption": vPrev.get("VSAVEOPT"),
                "Budgets": {b["ICATID"]: to_dec(b["MBUDGET"]) for b in vPrev.get("ABUDGETS") or []},
                "IncomeFrom": sFrom, "CopiedFrom": vPrev["VPERIODCD"]}
    return {"Saved": False, "ExpectedIncome": dInc, "PlannedPartner": dPartner, "SaveTarget": None,
            "SaveOption": None, "Budgets": {}, "IncomeFrom": sFrom}


# =========================
# FORMULA E - EXPENSE CAP & SAFE DAILY SPEND
# =========================
def expense_cap(pDb, pUserId: int, pCode: str, pDepth: int = 2) -> dict:
    # banyak halaman memanggil cap periode yang sama (Budgets, Advisor, Overview, Budget vs Actual) → sekali/request
    return dict(cached(("cap", pUserId, pCode, pDepth), lambda: _expense_cap(pDb, pUserId, pCode, pDepth)))


def _expense_cap(pDb, pUserId: int, pCode: str, pDepth: int = 2) -> dict:
    vPlan = plan_values(pDb, pUserId, pCode)
    vM = period_metrics(pDb, pUserId, pCode)
    dIncomeBasis = max(vPlan["ExpectedIncome"], vM["Income"])
    # Partner: biasanya MENGIRIM (budget < 0) → disisihkan sejak awal (yang lebih besar keluarnya: budget atau aktual).
    # Biasanya MENERIMA (budget ≥ 0) → baru dihitung setelah uangnya benar-benar masuk (aktual).
    dPartnerBasis = min(vPlan["PlannedPartner"], vM["PartnerNet"]) if vPlan["PlannedPartner"] < 0 \
        else vM["PartnerNet"]
    dDebt = debt_plan(pDb, pUserId, pCode)
    dSave = vPlan["SaveTarget"] or dZERO

    # Penalti = defisit periode lalu yang BELUM tertutup (carry forward): belanja rutin periode lalu dikurangi
    # Cap yang berlaku saat itu (sudah termasuk penalti periode sebelumnya). Defisit yang tidak tertutup terbawa
    # lagi; jika periode lalu hemat, tidak ada penalti. Hanya jika periode lalu punya rencana (tersimpan, atau
    # terbawa dari rencana tersimpan terakhir, supaya lupa menekan Save plan tidak menghapus penalti).
    # Periode lalu yang sudah di-Close memakai snapshot (angka resmi saat ditutup).
    dPenalty, dPrevOver = dZERO, dZERO
    sPrev = prd.add_months(pCode, -1)
    if pDepth > 0 and prd.get_global_config(pDb).get("BPENALTY") == "Y" \
            and (_plan_doc(pDb, pUserId, sPrev) or _last_saved_plan(pDb, pUserId, sPrev)):
        vSnap = pDb["MYFFAFIN_HISSNAPS"].find_one({"IUSERID": pUserId, "VPERIODCD": sPrev, "BHISTORIC": {"$ne": "Y"}})
        # Target tabungan yang TIDAK disetor tetap ada di dompet dan ikut terbelanjakan; bagian itu bukan
        # kekurangan uang sungguhan, jadi tidak ikut dijadikan penalti (tidak dihitung dua kali).
        if vSnap and vSnap.get("MEXPCAP") is not None and vSnap.get("MROUTEXP") is not None:
            dUnsaved = max(dZERO, to_dec(vSnap.get("MSAVETGT")) - to_dec(
                vSnap["MSAVEIN"] if vSnap.get("MSAVEIN") is not None else vSnap.get("MSAVEACT")))
            dPrevOver = max(dZERO, to_dec(vSnap["MROUTEXP"]) - to_dec(vSnap["MEXPCAP"]) - dUnsaved)
        else:
            vPrev = expense_cap(pDb, pUserId, sPrev, pDepth - 1)
            dUnsaved = max(dZERO, vPrev["SaveTarget"] - vPrev["Deposited"])
            dPrevOver = max(dZERO, vPrev["RoutineExpense"] + vPrev["GoalOver"] - vPrev["Cap"] - dUnsaved)
        dPenalty = dPrevOver

    dCarry = vPlan.get("CarryIn") or dZERO
    dCap = max(dZERO, dIncomeBasis + dPartnerBasis - dDebt - dSave - dPenalty + dCarry)
    # Bayar item goal dari uang bulanan = setoran goal (bukan belanja Cap). Bagian yang melebihi target setor
    # periode ini tetap uang bulanan yang sudah keluar, jadi mengurangi sisa Cap.
    dGoalOver = max(dZERO, min(vM["GoalDirect"], vM["Deposited"] - dSave))
    dRemain = dCap - vM["RoutineExpense"] - dGoalOver

    vP = prd.period_by_code(pDb, pCode)
    dToday = today_wib()
    if not vP:
        iDays = 0
    elif dToday < wib_date(vP["DSTART"]):
        iDays = (wib_date(vP["DEND"]) - wib_date(vP["DSTART"])).days + 1
    else:
        iDays = max(0, (wib_date(vP["DEND"]) - dToday).days + 1)
    dDaily = dZERO if iDays <= 0 or dRemain <= 0 else (dRemain / iDays).quantize(Decimal(1), ROUND_FLOOR)
    dBudgetTotal = sum(vPlan["Budgets"].values(), dZERO)
    # Realisasi cicilan: dibayar di periode ini & sisa tagihan yang jatuh tempo di periode ini
    dDebtPaid = dDebtLeft = dZERO
    if pDepth > 1:  # hanya untuk tampilan; perhitungan penalti periode lalu tidak memerlukannya
        dDebtPaid = sum((to_dec(x["MPAYAMT"]) for x in pDb["MYFFAFIN_TXNPAYMENTS"].find(
            {"IUSERID": pUserId, "VPERIODCD": pCode, "VSTATUS": "VALID"})), dZERO)
        dDebtLeft = sum((outstanding(x) for x in pDb["MYFFAFIN_TXNSCHEDS"].find(
            {"IUSERID": pUserId, "VPERIODCD": pCode, "VSTATUS": "ACTIVE", "BHISTORIC": {"$ne": "Y"}})), dZERO)
    return {
        "IncomeBasis": dIncomeBasis, "ActualIncome": vM["Income"], "PartnerBasis": dPartnerBasis,
        "ActualPartner": vM["PartnerNet"], "DebtPlan": dDebt, "SaveTarget": dSave, "Penalty": dPenalty,
        "CarryIn": dCarry,
        "Cap": dCap, "RoutineExpense": vM["RoutineExpense"], "Remain": dRemain, "DaysLeft": iDays,
        "DailySafe": dDaily, "OverBy": -dRemain if dRemain < 0 else dZERO, "BudgetTotal": dBudgetTotal,
        "BudgetGap": dCap - dBudgetTotal, "FromSavings": vM["FromSavings"], "Saved": vM["Saved"],
        "Deposited": vM["Deposited"], "UsedPlanned": vM["UsedPlanned"],
        "GoalDirect": vM["GoalDirect"], "SavedToGoal": vM["SavedToGoal"], "GoalOver": dGoalOver,
        "DebtPaid": dDebtPaid, "DebtLeft": dDebtLeft,
        "Plan": vPlan,
    }


def income_short(c: dict) -> dict | None:
    """Gaji/pemasukan yang SUDAH masuk lebih kecil dari Expected income di Plan yang tersimpan.
    Batas belanja tetap memakai rencana (tidak diubah diam-diam); user diberi tahu agar memperbarui Plan."""
    p = c["Plan"]
    dExp, dGot = p["ExpectedIncome"], c["ActualIncome"]
    if not p["Saved"] or dGot <= 0 or dGot >= dExp:
        return None
    return {"Expected": out(dExp), "Received": out(dGot), "Short": out(dExp - dGot)}


# =========================
# SMART SAVINGS ANALYZER (Formula H.7)
# =========================
def savings_options(pDb, pUserId: int, pCode: str, pMinSave: Decimal) -> dict:
    """Formula H.7 (revisi): opsi tabungan = % dari sisa SETELAH cicilan periode ini.
    Cicilan adalah kewajiban kontrak (harus dibayar), tabungan adalah pilihan; jadi yang bisa ditabung adalah
    rata-rata surplus (income − belanja rutin) dikurangi cicilan periode ini. Sebelumnya % diambil dari surplus
    sebelum cicilan sehingga opsi bisa melebihi uang yang benar-benar tersisa."""
    # Revisi (Des 2026): sama dengan PayLater Advisor
    # - pemasukan = yang lebih kecil antara rencana dan rata-rata pemasukan tetap (bulan bonus tidak jadi patokan)
    # - pasangan  = hanya yang biasanya dikirim (uang yang diterima belum pasti)
    # - cicilan   = cicilan per bulan yang biasa (rata-rata periode ini + 2 berikutnya), tidak terganggu bayar lebih awal
    vAvg = average_surplus(pDb, pUserId, pCode)
    dExpected = plan_values(pDb, pUserId, pCode)["ExpectedIncome"]
    dIncome = dSurplus = None
    sIncomeFrom = "none"
    if vAvg["Count"]:
        dReg = vAvg["AvgRegular"]
        dIncome = min(dExpected, dReg) if dExpected > 0 else dReg
        sIncomeFrom = "expected" if dExpected > 0 and dExpected < dReg else "average"
        dSurplus = dIncome + min(dZERO, vAvg["AvgPartner"]) - vAvg["AvgRoutine"]
    dDebt = debt_typical(pDb, pUserId, pCode)
    aDebt3 = [{"Period": c, "Amount": out(debt_plan(pDb, pUserId, c))}
              for c in (pCode, prd.add_months(pCode, 1), prd.add_months(pCode, 2))]
    dBase = max(dZERO, (dSurplus or dZERO) - dDebt)
    aOpts = []
    for sKey, dPct in vOPTIONS.items():
        dVal = (dBase * dPct / 1000).quantize(Decimal(1), ROUND_HALF_UP) * 1000
        aOpts.append({"Key": sKey, "Pct": int(dPct * 100), "Amount": out(dVal), "BelowGoals": dVal < pMinSave})
    return {
        "Count": vAvg["Count"], "Limited": vAvg["Limited"],
        "Periods": [{"Period": r["Period"], "Income": out(r["IncomeRegular"] + r["PartnerNet"]), "Regular": out(r["IncomeRegular"]),
                     "Partner": out(r["PartnerNet"]), "Routine": out(r["RoutineCore"]), "Source": r["Source"]}
                    for r in vAvg["Periods"]],
        "AvgIncome": out(dIncome) if dIncome is not None else None, "IncomeFrom": sIncomeFrom,
        "AvgRegular": out(vAvg["AvgRegular"]) if vAvg["Count"] else None, "Expected": out(dExpected),
        "AvgPartner": out(min(dZERO, vAvg["AvgPartner"])) if vAvg["Count"] else None,
        "AvgRoutine": out(vAvg["AvgRoutine"]) if vAvg["AvgRoutine"] is not None else None,
        "AvgSurplus": out(dSurplus) if dSurplus is not None else None,
        "DebtPlan": out(dDebt), "Debt3": aDebt3, "Base": out(dBase),
        # sebelum dibatasi 0: minus = pemasukan rata-rata tidak cukup menutup belanja & cicilan (ditampilkan sebagai peringatan)
        "BaseRaw": out((dSurplus or dZERO) - dDebt) if dSurplus is not None else None,
        "MinSave": out(pMinSave), "Options": aOpts if vAvg["Count"] else [],
    }


# =========================
# SIMPAN
# =========================
def editable_codes(pDb) -> list[str]:
    """Periode yang rencananya boleh diubah: sejak go-live & dalam jendela koreksi, s.d. periode depan."""
    vCur = prd.current_period(pDb)
    sCur = vCur["VPERIODCD"]
    sNext = prd.ensure_period(pDb, wib_date(vCur["DEND"]) + timedelta(days=1))["VPERIODCD"]
    sFrom = max(prd.oldest_open_code(pDb), go_live_code(pDb) or sCur)
    aOut = []
    for vP in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$gte": sFrom, "$lte": sNext}, "VSTATUS": "OPEN"}):
        aOut.append(vP["VPERIODCD"])
    return sorted(aOut)


def _assert_editable(pDb, pCode: str) -> None:
    if not go_live_code(pDb):
        raise TxnError(409, "Set the start date first (Users & Settings → Initial Setup)")
    aCodes = editable_codes(pDb)
    if pCode not in aCodes:
        if aCodes and pCode > aCodes[-1]:
            raise TxnError(409, "You can plan up to the next period only")
        raise TxnError(409, f"The plan for {pCode} can no longer be changed")


def _amount(pValue, pLabel: str, pAllowNeg: bool = False) -> Decimal:
    try:
        return parse_amount(pValue if pValue not in (None, "") else 0, pLabel, pAllowNeg)
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None


def _upsert(pDb, pUserId: int, pCode: str, pSet: dict) -> None:
    dNow = now_utc()
    vOld = pDb[sCOL_PLAN].find_one({"IUSERID": pUserId, "VPERIODCD": pCode})
    if vOld:
        pDb[sCOL_PLAN].update_one({"IPLANID": vOld["IPLANID"]}, {"$set": dict(pSet, DUPDATED=dNow)})
        return
    vDef = plan_values(pDb, pUserId, pCode)
    vDoc = {"IPLANID": next_seq(pDb, "SE_TXNPLANS"), "IUSERID": pUserId, "VPERIODCD": pCode,
            "MEXPINCOME": to_d128(vDef["ExpectedIncome"]), "MPLANTRF": to_d128(vDef["PlannedPartner"]),
            "MSAVETGT": to_d128(vDef["SaveTarget"]) if vDef["SaveTarget"] is not None else None,
            "VSAVEOPT": vDef["SaveOption"],
            "ABUDGETS": [{"ICATID": k, "MBUDGET": to_d128(v)} for k, v in vDef["Budgets"].items()],
            "DCREATED": dNow, "DUPDATED": dNow}
    vDoc.update(pSet)
    pDb[sCOL_PLAN].insert_one(vDoc)


def save_plan(pDb, pUser: dict, pCode: str, pIn: dict) -> None:
    _assert_editable(pDb, pCode)
    dInc = _amount(pIn.get("expectedIncome"), "Expected income")
    dTrf = _amount(pIn.get("plannedPartner"), "Planned partner transfer", True)
    sOpt = str(pIn.get("saveOption") or "CUSTOM").upper()
    if sOpt not in (*vOPTIONS, "CUSTOM"):
        raise TxnError(422, "Savings option is invalid")
    dSave = _amount(pIn.get("savingsTarget"), "Savings target")
    _upsert(pDb, pUser["IUSERID"], pCode, {"MEXPINCOME": to_d128(dInc), "MPLANTRF": to_d128(dTrf),
                                           "MSAVETGT": to_d128(dSave), "VSAVEOPT": sOpt})
    write_audit(pDb, pUser["IUSERID"], "PLAN_SAVED", "PLAN", None,
                {"Period": pCode, "Income": str(dInc), "Partner": str(dTrf), "Save": str(dSave), "Option": sOpt})


def save_budgets(pDb, pUser: dict, pCode: str, pRows: list[dict]) -> None:
    _assert_editable(pDb, pCode)
    vCats = {c["ICATID"]: c for c in pDb[sCOL_C].find({"VCATTYPE": "EXPENSE"})}
    aClean, dTotal = [], dZERO
    for vRow in pRows:
        iCat = int(vRow.get("categoryId") or 0)
        if iCat not in vCats:
            raise TxnError(422, "Budgets are for expense categories only")
        if vRow.get("amount") in (None, "", "0", 0):
            continue
        dAmt = _amount(vRow.get("amount"), vCats[iCat]["VCATNM"])
        aClean.append({"ICATID": iCat, "MBUDGET": to_d128(dAmt)})
        dTotal += dAmt
    vCap = expense_cap(pDb, pUser["IUSERID"], pCode)
    if dTotal > vCap["Cap"]:
        sOver = f"{out(dTotal - vCap['Cap']):,}".replace(",", ".")
        raise TxnError(422, f"Category budgets are Rp {sOver} over the spending limit. Lower some budgets first.")
    _upsert(pDb, pUser["IUSERID"], pCode, {"ABUDGETS": aClean})
    write_audit(pDb, pUser["IUSERID"], "BUDGET_SAVED", "PLAN", None, {"Period": pCode, "Total": str(dTotal)})


def category_rows(pDb, pUserId: int, pCode: str, pBudgets: dict) -> list[dict]:
    from services.budget.budget_suggest import suggestions  # hindari import melingkar
    vSpent = routine_by_category(pDb, pUserId, pCode)
    vForGoal = goal_by_category(pDb, pUserId, pCode)
    vSug = suggestions(pDb, pUserId, pCode, lambda k: plan_values(pDb, pUserId, k)["Budgets"])
    aOut = []
    for c in pDb[sCOL_C].find({"VCATTYPE": "EXPENSE"}).sort("VCATNM", 1):
        dB, dS = pBudgets.get(c["ICATID"]), vSpent.get(c["ICATID"], dZERO)
        if c.get("BACTIVE") != "Y" and dB is None and dS == 0 and not vForGoal.get(c["ICATID"]):
            continue
        g = vSug.get(c["ICATID"], {})
        aOut.append({"CategoryId": c["ICATID"], "Name": c["VCATNM"], "Budget": out(dB) if dB is not None else None,
                     "Spent": out(dS), "Left": out(dB - dS) if dB is not None else None,
                     "ForGoal": out(vForGoal[c["ICATID"]]) if vForGoal.get(c["ICATID"]) else None,
                     "Over": dB is not None and dS > dB, "Fixed": c.get("BFIXED") == "Y",
                     "Suggest": out(g["Suggest"]) if g.get("Suggest") is not None else None,
                     "SuggestFrom": g.get("From"), "Avg": out(g["Avg"].quantize(Decimal(1)))
                     if g.get("Avg") is not None else None, "Flag": g.get("Flag"),
                     "History": [{"Period": h["Period"], "Budget": out(h["Budget"]) if h["Budget"] is not None
                                  else None, "Actual": out(h["Actual"])} for h in g.get("History", [])]})
    return aOut
