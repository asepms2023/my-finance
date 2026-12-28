# =========================
# PAYLATER ADVISOR (BRD 6.5, Formula F & J)
# Safe Limit = ruang aman untuk cicilan BARU per periode:
#   surplus rata-rata 3 periode lengkap − tabungan − cicilan yang sudah ada (− penalti, bulan ini saja)
#   Tabungan = MAX(target tabungan F.4, kebutuhan setoran goal ber-deadline periode itu) agar goal tidak terlewat
#   (penyempurnaan BRD F.5: sebelumnya hanya target tabungan)
# Emergency Fund hanya memberi peringatan (WARNING); Safe Limit tidak diubah.
# Surplus untuk berutang (paling hati-hati):
#   income  = MIN(Expected income rencana, rata-rata income TETAP/Regular 3 periode) → THR/allowance tidak menaikkan
#   partner = rata-rata partner jika biasanya MENGIRIM (negatif), selain itu 0 (uang yang belum masuk tidak dihitung)
#   belanja = rata-rata belanja rutin TANPA one-off
# =========================
from decimal import Decimal

from core.money import dZERO, out, to_dec
from services.period import period_service as prd
from services.budget.budget_service import expense_cap, plan_values
from services.goal.goal_service import goal_balances, goal_need_by_period, share_of
from services.installment.installment_common import debt_typical, outstanding
from services.budget.plan_metrics import average_surplus
from services.transaction.txn_common import partner_of
from services.wallet.wallet_service import reserved_by_wallet, wallet_balances
from core.reqcache import cached

sCOL_S = "MYFFAFIN_TXNSCHEDS"
sCOL_P = "MYFFAFIN_TXNPAYMENTS"
sCOL_PLAN = "MYFFAFIN_TXNPLANS"
nTIMELINE = 6
dDEFAULT_SAVE = Decimal("0.6")


def debt_plan_map(pDb, pUserId: int) -> dict:
    """Formula D untuk SEMUA periode sekaligus (2 query, sama persis dengan installment_common.debt_plan)."""
    dBuf = to_dec(prd.get_global_config(pDb).get("NBUFFERPCT"))
    vOut = {}
    for v in pDb[sCOL_S].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE"}):
        if v.get("VCONFSTAT") == "CONFIRMED":
            dEst = to_dec(v["MCONFAMT"])
        elif v.get("VMODE") == "ADJUSTMENT":
            dEst = to_dec(v["MBASEAMT"]) * (1 + dBuf)
        else:
            dEst = to_dec(v["MBASEAMT"])
        vOut[v["VPERIODCD"]] = vOut.get(v["VPERIODCD"], dZERO) + max(dZERO, dEst - to_dec(v.get("MEARLYPAID")))
    for p in pDb[sCOL_P].find({"IUSERID": pUserId, "VSTATUS": "VALID", "BEARLY": "Y"}):
        vOut[p["VPERIODCD"]] = vOut.get(p["VPERIODCD"], dZERO) + to_dec(p["MPAYAMT"])
    return {k: v.quantize(Decimal("0.01")) for k, v in vOut.items()}


class SafeLimitCalc:
    """Menghitung Safe Limit untuk periode mana pun (t+k) dengan data yang dibaca sekali."""

    def __init__(self, pDb, pUserId: int):
        self.sCur = prd.current_period(pDb)["VPERIODCD"]
        self.vAvg = average_surplus(pDb, pUserId, self.sCur)
        self.dExpected = plan_values(pDb, pUserId, self.sCur)["ExpectedIncome"]
        if self.vAvg["Count"]:
            dReg = self.vAvg["AvgRegular"]
            self.dIncome = min(self.dExpected, dReg) if self.dExpected > 0 else dReg
            self.sIncomeFrom = "expected" if self.dExpected > 0 and self.dExpected < dReg else "average"
            self.dPartner = min(dZERO, self.vAvg["AvgPartner"])
            self.dSurplus = self.dIncome + self.dPartner - self.vAvg["AvgRoutine"]
        else:
            self.dIncome = self.dPartner = self.dSurplus = dZERO
            self.sIncomeFrom = "none"
        self.vDebt = debt_plan_map(pDb, pUserId)
        self.vSave = {v["VPERIODCD"]: to_dec(v["MSAVETGT"]) for v in pDb[sCOL_PLAN].find({"IUSERID": pUserId})
                      if v.get("MSAVETGT") is not None}
        self.vCap = expense_cap(pDb, pUserId, self.sCur)
        self.dPenalty = self.vCap["Penalty"]
        self.dGoalNow, self.aGoalAhead = goal_need_by_period(pDb, pUserId, self.sCur)

    def goal_need(self, pCode: str) -> Decimal:
        """Kebutuhan setoran goal (bagian user) di periode itu; goal yang deadline-nya lewat tidak dihitung."""
        if pCode == self.sCur:
            return self.dGoalNow.quantize(Decimal("0.01"))
        return sum((d for sDead, d in self.aGoalAhead if sDead >= pCode), dZERO).quantize(Decimal("0.01"))

    def save_target(self, pCode: str) -> tuple[Decimal, str]:
        """F.4: rencana periode itu → rencana periode berjalan → 60% sisa setelah cicilan."""
        if pCode in self.vSave:
            return self.vSave[pCode], "plan"
        if self.sCur in self.vSave:
            return self.vSave[self.sCur], "current plan"
        # rencana periode berjalan belum disimpan: pakai target yang sama dengan Budgets (lanjutan rencana terakhir)
        if self.vCap.get("SaveTarget"):
            return self.vCap["SaveTarget"], "current plan"
        # Belum ada rencana: 60% dari sisa SETELAH cicilan periode itu (cicilan = kewajiban, didahulukan)
        dLeft = max(dZERO, self.dSurplus - self.vDebt.get(pCode, dZERO))
        return (dLeft * dDEFAULT_SAVE).quantize(Decimal("0.01")), "60% of what is left after installments"

    def at(self, pCode: str) -> dict:
        dSave, sFrom = self.save_target(pCode)
        dGoal = self.goal_need(pCode)
        dReserve = max(dSave, dGoal)  # tabungan yang disisihkan: target atau kebutuhan goal, mana yang lebih besar
        dCeiling = max(dZERO, self.dSurplus - dReserve)
        dDebt = self.vDebt.get(pCode, dZERO)
        dPen = self.dPenalty if pCode == self.sCur else dZERO
        return {"Period": pCode, "SaveTarget": dSave, "SaveFrom": sFrom, "GoalNeed": dGoal, "Reserve": dReserve,
                "ReserveFrom": "goals" if dGoal > dSave else "target", "Ceiling": dCeiling, "DebtPlan": dDebt,
                "Penalty": dPen, "SafeLimit": max(dZERO, dCeiling - dDebt - dPen)}


# =========================
# UANG SAYA SEKARANG (rincian bertahap, untuk dipahami)
# Prinsip akuntansi: uang bebas = aset lancar − kewajiban lancar.
#   Kewajiban lancar  = tagihan cicilan yang jatuh tempo s.d. periode berjalan (termasuk yang telat) + tagihan kartu kredit
#   Cicilan bulan-bulan berikutnya (LaterBills) TIDAK dikurangkan: dibayar dari gaji bulan-bulan itu dan sudah dihitung
#   di Safe Limit (Formula F). Mengurangkannya di sini berarti menghitungnya dua kali. Tetap tampil sebagai informasi,
#   dan tetap masuk Sisa Hutang / Net di Overview (Formula C.7).
# Semua dompet tunai/bank − uang goal = bebas di dompet − tagihan periode ini − tagihan kartu kredit = uang bebas
# =========================
def money_now(pDb, pUser: dict) -> dict:
    iMe = pUser["IUSERID"]
    sCur = prd.current_period(pDb)["VPERIODCD"]
    aAll = list(pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": iMe, "VSTATUS": "ACTIVE"}))
    vBal = wallet_balances(pDb, aAll)
    aCash = [w for w in aAll if w["VWALLETTYP"] != "CREDIT"]
    vRes = reserved_by_wallet(pDb, [w["IWALLETID"] for w in aCash])
    dWallets = sum((vBal[w["IWALLETID"]] for w in aCash), dZERO)
    dGoals = sum(vRes.values(), dZERO)
    dBills = dLater = dZERO
    for v in pDb[sCOL_S].find({"IUSERID": iMe, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}}):
        if v.get("VPERIODCD", "") <= sCur:
            dBills += outstanding(v)
        else:
            dLater += outstanding(v)
    dCards = sum((-min(dZERO, vBal[w["IWALLETID"]]) for w in aAll if w["VWALLETTYP"] == "CREDIT"), dZERO)
    # Uang di dompet Tabungan yang belum ditandai ke goal: tetap milik kita (Total & kekayaan bersih),
    # tapi bukan uang bebas, karena dompet Tabungan tidak dipakai untuk belanja (hanya Bank Fee)
    dSavUntag = sum((max(dZERO, vBal[w["IWALLETID"]] - vRes.get(w["IWALLETID"], dZERO))
                     for w in aCash if w.get("BSAVINGS") == "Y"), dZERO)
    dFreeIn = dWallets - dGoals - dSavUntag
    return {"Wallets": dWallets, "Goals": dGoals, "SavingsUntagged": dSavUntag, "FreeInWallets": dFreeIn,
            "Bills": dBills, "LaterBills": dLater, "CardDebt": dCards, "FreeCash": dFreeIn - dBills - dCards}


aEF_MONTHS = (3, 6, 9, 12)
nEF_DEFAULT = 6


def ef_months(pDb) -> int:
    """Target dana darurat dalam bulan (Users & Settings). Default 6: penghasilan tidak tetap + ada cicilan."""
    n = prd.get_global_config(pDb).get("IEFMONTHS")
    return n if n in aEF_MONTHS else nEF_DEFAULT


def ef_basis(pDb, pUserId: int) -> dict | None:
    from core.reqcache import cached
    return cached(("ef_basis", pUserId), lambda: _ef_basis(pDb, pUserId))


def _ef_basis(pDb, pUserId: int) -> dict | None:
    """Dasar dana darurat (Des 2026): pengeluaran WAJIB per bulan =
    rata-rata belanja kategori Kebutuhan pokok (tanpa one-off) di periode tercatat yang sudah selesai
    (sejak go-live, maks. 3: 1 periode -> rata-rata 1, lalu 2, lalu 3; ringkasan sebelum go-live tidak dipakai
    karena tidak punya rincian kategori) + cicilan per bulan yang biasa (periode ini + 2 berikutnya)."""
    from services.budget.plan_metrics import go_live_code, recur_spread, routine_by_category
    from services.installment.installment_common import debt_plan
    from services.settings.category_service import essential_ids
    sCur = prd.current_period(pDb)["VPERIODCD"]
    sGoLive = go_live_code(pDb)
    if not sGoLive:
        return None
    aEss = essential_ids(pDb)
    aPer = []
    for k in range(1, 4):
        sPrev = prd.add_months(sCur, -k)
        if sPrev < sGoLive:
            break
        vCat = routine_by_category(pDb, pUserId, sPrev, pCore=True)
        vSpr = recur_spread(pDb, pUserId, sPrev)  # tagihan tiap N bulan berkategori pokok: nominal ÷ N
        dEssP = sum((d for i, d in vCat.items() if i in aEss), dZERO) + sum((d for i, d in vSpr.items() if i in aEss), dZERO)
        aPer.append({"Period": sPrev, "Amount": max(dZERO, dEssP)})
    if not aPer:
        return None
    dEss = (sum((p["Amount"] for p in aPer), dZERO) / len(aPer)).quantize(Decimal(1))
    aDebt = [{"Period": c, "Amount": debt_plan(pDb, pUserId, c)} for c in (sCur, prd.add_months(sCur, 1), prd.add_months(sCur, 2))]
    dDebt = debt_typical(pDb, pUserId, sCur)
    # goal berulang yang ditandai "wajib dibayar walaupun penghasilan berhenti": target ÷ N per bulan (bagian user)
    aGW = []
    for g in pDb["MYFFAFIN_MSTGOALS"].find({"VSTATUS": "ACTIVE", "BMUSTPAY": "Y", "IREPEATM": {"$gte": 1}}):
        dSh = share_of(g, pUserId)
        if dSh > 0:
            aGW.append({"Name": g["VGOALNM"], "Every": int(g["IREPEATM"]),
                        "Amount": (to_dec(g["MTARGET"]) * dSh / int(g["IREPEATM"])).quantize(Decimal(1))})
    dGW = sum((x["Amount"] for x in aGW), dZERO)
    return {"Essential": dEss, "Periods": aPer, "Debt": aDebt, "DebtAvg": dDebt, "MustPayGoals": aGW,
            "Monthly": dEss + dDebt + dGW}


def ef_monthly(pDb, pUserId: int, pAvgRoutine=None) -> Decimal | None:
    """Pengeluaran wajib per bulan untuk dana darurat (lihat ef_basis). pAvgRoutine tidak dipakai lagi."""
    vB = ef_basis(pDb, pUserId)
    return vB["Monthly"] if vB else None


def emergency_fund(pDb, pUser: dict, pAvgRoutine) -> dict:
    iMe = pUser["IUSERID"]
    vPartner = partner_of(pDb, pUser)
    aEF = [g for g in pDb["MYFFAFIN_MSTGOALS"].find({"BEMERGENCY": "Y", "VSTATUS": {"$ne": "CANCELLED"}})
           if g["VSCOPE"] == "JOINT" or g["IOWNERID"] in (iMe, (vPartner or {}).get("IUSERID"))]
    vBal = goal_balances(pDb, [g["IGOALID"] for g in aEF])
    dMine = sum((vBal[g["IGOALID"]] * share_of(g, iMe) for g in aEF), dZERO)
    nMonths = ef_months(pDb)
    dMonthly = ef_monthly(pDb, iMe, pAvgRoutine)
    if dMonthly is None:
        return {"Status": "NO_DATA", "Balance": out(dMine), "TargetMonths": nMonths, "HasGoal": bool(aEF)}
    dTarget = (nMonths * dMonthly).quantize(Decimal(1))
    dMonths = (dMine / dMonthly).quantize(Decimal("0.01")) if dMonthly > 0 else None
    dGap = max(dZERO, dTarget - dMine)
    bWarn = dMine < dTarget
    sReason = None
    if bWarn:
        sMonths = f"{dMonths:.1f}" if dMonths is not None else "0"
        sGap = f"{out(dGap):,.0f}".replace(",", ".")
        sReason = (f"Emergency fund covers {sMonths} months of must-pay expenses (target {nMonths} months, "
                   f"short by Rp {sGap}). If your income stops, a new installment would have to be paid from a fund "
                   f"that cannot yet cover {nMonths} months of spending and installments. Consider building the "
                   "emergency fund first or choosing a smaller installment.")
    return {"Status": "WARNING" if bWarn else "OK", "Balance": out(dMine), "Target": out(dTarget),
            "Months": out(dMonths) if dMonths is not None else None, "Gap": out(dGap), "Reason": sReason,
            "TargetMonths": nMonths, "Monthly": out(dMonthly), "HasGoal": bool(aEF)}


# =========================
# HALAMAN ADVISOR
# =========================
def _ending_in(pDb, pUserId: int) -> dict:
    """Kontrak yang lunas (jadwal terakhir) per periode."""
    vLast, vOpen, vSchedOf = {}, set(), {}
    for v in pDb[sCOL_S].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE"},
                              {"IINSTLID": 1, "VPERIODCD": 1, "VPAYSTAT": 1, "ISCHEDID": 1}):
        vLast[v["IINSTLID"]] = max(vLast.get(v["IINSTLID"], ""), v["VPERIODCD"])
        vSchedOf[v["ISCHEDID"]] = v["IINSTLID"]
        if v.get("VPAYSTAT") != "PAID":
            vOpen.add(v["IINSTLID"])
    # Kontrak yang sudah dibayar lunas lebih awal: lunasnya di periode pembayaran terakhir, bukan jatuh tempo terakhir
    vPaidAt = {}
    for p in pDb[sCOL_P].find({"ISCHEDID": {"$in": list(vSchedOf)}, "VSTATUS": "VALID"}, {"ISCHEDID": 1, "VPERIODCD": 1}):
        iC = vSchedOf[p["ISCHEDID"]]
        vPaidAt[iC] = max(vPaidAt.get(iC, ""), p["VPERIODCD"])
    for iC in vLast:
        if iC not in vOpen and vPaidAt.get(iC):
            vLast[iC] = vPaidAt[iC]
    vNames = {c["IINSTLID"]: c["VPROVIDER"] for c in pDb["MYFFAFIN_MSTINSTALLS"].find(
        {"IINSTLID": {"$in": list(vLast)}, "VSTATUS": {"$ne": "CANCELLED"}})}
    vOut = {}
    for iId, sCode in vLast.items():
        if iId in vNames:
            vOut.setdefault(sCode, []).append(vNames[iId])
    return vOut


def advisor_view(pDb, pUser: dict) -> dict:
    vCalc = SafeLimitCalc(pDb, pUser["IUSERID"])
    vAvg = vCalc.vAvg
    vEnding = _ending_in(pDb, pUser["IUSERID"])
    aRows = []
    for k in range(nTIMELINE):
        sCode = prd.add_months(vCalc.sCur, k)
        v = vCalc.at(sCode)
        aRows.append({"Period": sCode, "Label": _label(pDb, sCode), "DebtPlan": out(v["DebtPlan"]),
                      "Reserve": out(v["Reserve"]), "ReserveFrom": v["ReserveFrom"],
                      "Ceiling": out(v["Ceiling"]), "Penalty": out(v["Penalty"]), "SafeLimit": out(v["SafeLimit"]),
                      "Ending": vEnding.get(sCode, [])})
    vBest = max(aRows, key=lambda r: r["SafeLimit"]) if aRows else None
    vNow = vCalc.at(vCalc.sCur)
    return {
        "Period": vCalc.sCur,
        "HasData": vAvg["Count"] > 0, "Limited": vAvg["Limited"], "Count": vAvg["Count"],
        "Periods": [_label(pDb, r["Period"]) for r in vAvg["Periods"]],
        # angka per periode yang dipakai rata-rata (untuk "contoh hitungan" di panel ⓘ)
        "PerPeriod": [{"Period": r["Period"], "Label": _label(pDb, r["Period"]), "Regular": out(r["IncomeRegular"]),
                       "Partner": out(r["PartnerNet"]), "Routine": out(r["RoutineCore"])} for r in vAvg["Periods"]],
        # AvgIncome = uang masuk yang dipakai Advisor (income + partner, versi hati-hati); rinciannya ikut dikirim
        "AvgIncome": out(vCalc.dIncome + vCalc.dPartner) if vAvg["Count"] else None,
        "AvgRoutine": out(vAvg["AvgRoutine"]) if vAvg["AvgRoutine"] is not None else None,
        "AvgSurplus": out(vCalc.dSurplus) if vAvg["Count"] else None,
        "IncomeBasis": {"Expected": out(vCalc.dExpected), "AvgRegular": out(vAvg["AvgRegular"])
                        if vAvg["AvgRegular"] is not None else None, "Used": out(vCalc.dIncome),
                        "From": vCalc.sIncomeFrom, "AvgPartner": out(vAvg["AvgPartner"])
                        if vAvg["AvgPartner"] is not None else None, "PartnerUsed": out(vCalc.dPartner)},
        "SaveTarget": out(vNow["SaveTarget"]), "SaveFrom": vNow["SaveFrom"], "GoalNeed": out(vNow["GoalNeed"]),
        "Reserve": out(vNow["Reserve"]), "ReserveFrom": vNow["ReserveFrom"],
        "Ceiling": out(vNow["Ceiling"]), "SafeLimitNow": out(vNow["SafeLimit"]),
        "DebtNow": out(vNow["DebtPlan"]), "PenaltyNow": out(vNow["Penalty"]),
        "Best": {"Period": vBest["Period"], "Label": vBest["Label"], "SafeLimit": vBest["SafeLimit"]} if vBest else None,
        "Timeline": aRows,
        "Emergency": emergency_fund(pDb, pUser, vAvg["AvgRoutine"]),
        "Money": {k: out(v) for k, v in money_now(pDb, pUser).items()},
        "PlanLeft": out(vCalc.vCap["DebtLeft"] + max(dZERO, vCalc.vCap["SaveTarget"] - vCalc.vCap["Deposited"])
                        + vCalc.vCap["Remain"]),
        "BufferPct": int(to_dec(prd.get_global_config(pDb).get("NBUFFERPCT")) * 100),
    }


def label_map(pDb, pCodes: list) -> dict:
    """Label periode untuk banyak kode sekaligus (1 query); periode yang belum dibuat diberi label serupa."""
    vFound = {v["VPERIODCD"]: v["VLABEL"] for v in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$in": pCodes}},
                                                                              {"VPERIODCD": 1, "VLABEL": 1})}
    # periode yang belum dibuat: label satu bulan yang sama seperti periode biasa ("Jun 2027")
    return {sCode: vFound.get(sCode) or prd.make_label(sCode) for sCode in pCodes}


def _label(pDb, pCode: str) -> str:
    # dipanggil per baris (proyeksi, rata-rata) -> satu query per kode periode per request saja
    return cached(("plabel", pCode), lambda: label_map(pDb, [pCode])[pCode])
