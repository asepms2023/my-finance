# =========================
# ANGKA PER PERIODE (Bab 4.2) - dipakai Budgets, Savings Analyzer, PayLater Advisor, Overview
# - Income         : Σ INCOME (ACTIVE)
# - Partner Net    : Σ transfer PARTNER diterima − Σ dikirim (SETTLE tidak dihitung)
# - Routine Expense: Σ EXPENSE dengan VSOURCE MANUAL/TRFFEE/RECUR/SPLIT (termasuk dari kartu kredit)
#                    Tidak termasuk cicilan, ADVANCE, dan belanja dari tabungan (GOALSPEND)
# - Debt Expense   : Σ EXPENSE INSTALLMENT / INSTALLPAY
# - From Savings   : Σ EXPENSE GOALSPEND (dibelanjakan langsung dari tabungan; tidak memotong Expense Cap)
# - Saved          : Σ setoran − Σ penarikan goal oleh user di periode itu (tanpa saldo historis)
# - IncomeRegular  : Σ INCOME berkategori Regular = YES (gaji). Belum ada kategori bertanda → semua income dianggap tetap.
#                    Dipakai untuk RATA-RATA (Advisor, Savings Analyzer); cap periode berjalan tetap memakai semua income.
# - OneOff         : bagian Routine Expense yang dicentang One-off. Tetap masuk Actual & cap, tidak ikut rata-rata.
# - RecurLumpy     : bagian Routine Expense dari transaksi berulang TIAP N BULAN (N > 1). Tetap masuk Actual & cap
#                    di periode jatuh temponya, tapi untuk RATA-RATA (Advisor, Savings Analyzer, dana darurat) diganti
#                    nominal ÷ N per periode (recur_spread) supaya rata-rata tidak naik-turun tergantung bulan jatuh tempo.
# - GoalDirect     : belanja rutin yang DITAUTKAN ke item goal (dibayar dari uang bulanan). Bukan Expense Cap:
#                    dihitung sebagai setoran goal periode ini (masuk Deposited). Periode tertutup tetap dari snapshot.
# =========================
from decimal import Decimal

from core.money import dZERO, to_dec
from core.reqcache import active as reqcache_active
from core.reqcache import cached
from core.timeutil import wib_date
from services.period import period_service as prd

sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_F = "MYFFAFIN_TXNTRANSFRS"
sCOL_X = "MYFFAFIN_TXNGOALTRXS"
sCOL_SNAPS = "MYFFAFIN_HISSNAPS"
aROUTINE = ("MANUAL", "TRFFEE", "RECUR", "SPLIT")
aDEBT = ("INSTALLMENT", "INSTALLPAY")
nAVG_PERIODS = 3


def period_metrics(pDb, pUserId: int, pCode: str) -> dict:
    # Satu halaman bisa meminta periode yang sama dua kali (Expense Cap periode lalu & Analyzer)
    return dict(cached(("pm", pUserId, pCode), lambda: _period_metrics(pDb, pUserId, pCode)))


def regular_ids(pDb) -> set | None:
    """ICATID income bertanda Regular; None = belum ada yang ditandai (semua income dianggap tetap)."""
    return cached(("regular-ids",), lambda: {c["ICATID"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find(
        {"VCATTYPE": "INCOME", "BREGULAR": "Y"}, {"ICATID": 1})} or None)


def refund_ids(pDb) -> set:
    """ICATID income bertanda Pengembalian (mis. Reimbursement): bukan pemasukan, melainkan mengurangi belanja."""
    return cached(("refund-ids",), lambda: {c["ICATID"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find(
        {"VCATTYPE": "INCOME", "BREFUND": "Y"}, {"ICATID": 1})})


def refund_target(pDb, pTrans: dict):
    """Kategori belanja yang diganti oleh pengembalian ini; kosong = Other Expense (bila ada)."""
    if pTrans.get("ICATREF"):
        return pTrans["ICATREF"]
    return cached(("other-expense",), lambda: (pDb["MYFFAFIN_MSTCATEGRS"].find_one(
        {"VCATTYPE": "EXPENSE", "VCATNM": "Other Expense"}, {"ICATID": 1}) or {}).get("ICATID"))


# =========================
# BACA SEKALI PER REQUEST GET: transaksi/transfer/goal user untuk ±14 periode terakhir dibaca dengan 1 query
# per koleksi lalu dikelompokkan per periode (dulu: 3 query × tiap periode). Di luar GET / periode lebih lama → query biasa.
# =========================
nWINDOW = 14
vTRX_FIELDS = {"VPERIODCD": 1, "VTRANSTYPE": 1, "VSOURCE": 1, "MAMOUNT": 1, "ICATID": 1, "BONEOFF": 1, "ICATREF": 1,
               "IGITEMID": 1, "ISPLITID": 1, "IRECITID": 1}


def goal_split_ids(pDb) -> set:
    """Split bill yang ditautkan ke item goal: bagian tiap orang ikut dihitung sebagai setoran goal."""
    return cached(("goal-splits",), lambda: {s["ISPLITID"] for s in pDb["MYFFAFIN_TXNSPLITS"].find(
        {"IGITEMID": {"$ne": None}, "VSTATUS": "ACTIVE"}, {"ISPLITID": 1})})


def is_goal_payment(pDb, pTrans: dict) -> bool:
    """Belanja rutin untuk item goal (bukan dari tabungan goal)."""
    return bool(pTrans.get("IGITEMID")) or (pTrans.get("ISPLITID") is not None and pTrans["ISPLITID"] in goal_split_ids(pDb))


def _window(pDb) -> str:
    return prd.add_months(prd.current_period(pDb)["VPERIODCD"], -nWINDOW)


def _grouped(pKey, fnFind) -> dict:
    def load():
        vOut = {}
        for v in fnFind():
            vOut.setdefault(v["VPERIODCD"], []).append(v)
        return vOut
    return cached(pKey, load)


def _rows(pDb, pUserId: int, pCode: str, sKind: str) -> list[dict]:
    """Baris ACTIVE milik user pada periode pCode untuk sKind: trans | trf | goal."""
    sFrom = _window(pDb) if reqcache_active() else None
    if sFrom is not None and pCode >= sFrom:
        if sKind == "trans":
            vG = _grouped(("w-trans", pUserId), lambda: pDb[sCOL_T].find(
                {"IUSERID": pUserId, "VSTATUS": "ACTIVE", "VPERIODCD": {"$gte": sFrom}}, vTRX_FIELDS))
        elif sKind == "trf":
            vG = _grouped(("w-trf", pUserId), lambda: pDb[sCOL_F].find(
                {"VSTATUS": "ACTIVE", "VTRFTYPE": "PARTNER", "VPERIODCD": {"$gte": sFrom},
                 "$or": [{"IUSERID": pUserId}, {"ITOUSERID": pUserId}]}))
        else:
            vG = _grouped(("w-goal", pUserId), lambda: pDb[sCOL_X].find(
                {"IUSERID": pUserId, "VSTATUS": "ACTIVE", "BHISTORIC": {"$ne": "Y"}, "VPERIODCD": {"$gte": sFrom}}))
        return vG.get(pCode, [])
    if sKind == "trans":
        return list(pDb[sCOL_T].find({"IUSERID": pUserId, "VPERIODCD": pCode, "VSTATUS": "ACTIVE"}, vTRX_FIELDS))
    if sKind == "trf":
        return list(pDb[sCOL_F].find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE", "VTRFTYPE": "PARTNER",
                                      "$or": [{"IUSERID": pUserId}, {"ITOUSERID": pUserId}]}))
    return list(pDb[sCOL_X].find({"IUSERID": pUserId, "VPERIODCD": pCode, "VSTATUS": "ACTIVE",
                                  "BHISTORIC": {"$ne": "Y"}}))


def lumpy_items(pDb) -> set:
    """IRECITID item berulang yang templatenya tiap N bulan (N > 1)."""
    def calc():
        aTpl = [r["IRECURID"] for r in pDb["MYFFAFIN_MSTRECURS"].find({"IEVERYM": {"$gt": 1}}, {"IRECURID": 1})]
        if not aTpl:
            return set()
        return {v["IRECITID"] for v in pDb["MYFFAFIN_TXNRECURS"].find({"IRECURID": {"$in": aTpl}}, {"IRECITID": 1})}
    return cached(("lumpy",), calc)


def _is_lumpy(pDb, v: dict) -> bool:
    return v.get("VSOURCE") == "RECUR" and v.get("IRECITID") in lumpy_items(pDb)


def recur_spread(pDb, pUserId: int, pCode: str) -> dict:
    """{ICATID: nominal ÷ N} untuk template pengeluaran berulang tiap N bulan (N > 1) yang berlaku di periode itu."""
    def calc():
        vP = prd.period_by_code(pDb, pCode)
        if not vP:
            return {}
        dS, dE = wib_date(vP["DSTART"]), wib_date(vP["DEND"])
        vOut = {}
        for r in pDb["MYFFAFIN_MSTRECURS"].find({"IUSERID": pUserId, "VTRANSTYPE": "EXPENSE", "IEVERYM": {"$gt": 1}}):
            if r.get("BACTIVE") != "Y" or wib_date(r["DSTART"]) > dE or (r.get("DEND") and wib_date(r["DEND"]) < dS):
                continue
            vOut[r.get("ICATID")] = vOut.get(r.get("ICATID"), dZERO) + to_dec(r["MAMOUNT"]) / int(r["IEVERYM"])
        return {k: v.quantize(Decimal(1)) for k, v in vOut.items()}
    return cached(("spread", pUserId, pCode), calc)


def _period_metrics(pDb, pUserId: int, pCode: str) -> dict:
    # Saved = setoran − penarikan (bersih); Deposited = setoran saja (dibandingkan dengan target tabungan);
    # UsedPlanned = dipakai dari tabungan untuk belanja (mode SPENT), mis. sinking fund service motor
    vM = {k: dZERO for k in ("Income", "PartnerNet", "RoutineExpense", "DebtExpense", "FromSavings", "Saved",
                             "Deposited", "UsedPlanned", "IncomeRegular", "OneOff", "GoalDirect", "RecurLumpy")}
    vReg = regular_ids(pDb)
    vRefund = refund_ids(pDb)
    vM["Refund"] = dZERO
    for v in _rows(pDb, pUserId, pCode, "trans"):
        dAmt = to_dec(v["MAMOUNT"])
        if v["VTRANSTYPE"] == "INCOME" and v.get("ICATID") in vRefund:
            # pengembalian (Reimbursement): mengurangi belanja sehari-hari, bukan menambah pemasukan
            vM["RoutineExpense"] -= dAmt
            vM["Refund"] += dAmt
        elif v["VTRANSTYPE"] == "INCOME":
            vM["Income"] += dAmt
            if vReg is None or v.get("ICATID") in vReg:
                vM["IncomeRegular"] += dAmt
        elif v["VTRANSTYPE"] == "EXPENSE":
            sSrc = v.get("VSOURCE")
            if sSrc in aROUTINE and is_goal_payment(pDb, v):
                vM["GoalDirect"] += dAmt  # dibayar langsung untuk item goal: progres goal, bukan Expense Cap
            elif sSrc in aROUTINE:
                vM["RoutineExpense"] += dAmt
                if v.get("BONEOFF") == "Y":
                    vM["OneOff"] += dAmt
                elif _is_lumpy(pDb, v):
                    vM["RecurLumpy"] += dAmt
            elif sSrc in aDEBT:
                vM["DebtExpense"] += dAmt
            elif sSrc == "GOALSPEND":
                vM["FromSavings"] += dAmt
    for v in _rows(pDb, pUserId, pCode, "trf"):
        dAmt = to_dec(v["MAMOUNT"])
        if v.get("ITOUSERID") == pUserId:
            vM["PartnerNet"] += dAmt
        if v["IUSERID"] == pUserId:
            vM["PartnerNet"] -= dAmt
    dBack = dZERO  # ditarik kembali (Pindahkan / Lepas): uangnya kembali bebas, jadi bukan tabungan
    for v in _rows(pDb, pUserId, pCode, "goal"):
        dAmt = to_dec(v["MAMOUNT"])
        vM["Saved"] += dAmt * (1 if v["VDIRECTION"] == "IN" else -1)
        if v["VDIRECTION"] == "IN":
            vM["Deposited"] += dAmt
        elif v.get("VOUTMODE") == "SPENT":
            vM["UsedPlanned"] += dAmt
        else:
            dBack += dAmt
    # Realisasi tabungan = setoran − yang ditarik kembali di periode yang sama (paling kecil 0).
    # Penarikan "Dipakai" (SPENT) tidak mengurangi: itu pemakaian yang direncanakan, ditampilkan terpisah.
    vM["DepositedGross"] = vM["Deposited"] + vM["GoalDirect"]
    vM["SavedToGoal"] = max(dZERO, vM["Deposited"] - dBack)  # disetor ke tabungan (tanpa bayar langsung)
    vM["Deposited"] = vM["SavedToGoal"] + vM["GoalDirect"]
    return vM


def _rbc(pDb, pUserId: int, pCode: str) -> dict:
    """{all, core, goal}: belanja rutin per kategori (semua / tanpa one-off) & yang dibayar untuk item goal."""
    def calc() -> dict:
        vOut, vCore, vGoal = {}, {}, {}
        vRefund = refund_ids(pDb)
        for v in _rows(pDb, pUserId, pCode, "trans"):
            if v["VTRANSTYPE"] == "INCOME" and v.get("ICATID") in vRefund:
                iCat = refund_target(pDb, v)  # pengembalian mengurangi belanja kategori yang diganti
                vOut[iCat] = vOut.get(iCat, dZERO) - to_dec(v["MAMOUNT"])
                vCore[iCat] = vCore.get(iCat, dZERO) - to_dec(v["MAMOUNT"])
                continue
            if v["VTRANSTYPE"] != "EXPENSE" or v.get("VSOURCE") not in aROUTINE:
                continue
            dAmt = to_dec(v["MAMOUNT"])
            if is_goal_payment(pDb, v):
                vGoal[v.get("ICATID")] = vGoal.get(v.get("ICATID"), dZERO) + dAmt
                continue
            vOut[v.get("ICATID")] = vOut.get(v.get("ICATID"), dZERO) + dAmt
            if v.get("BONEOFF") != "Y" and not _is_lumpy(pDb, v):  # tiap N bulan: lihat recur_spread
                vCore[v.get("ICATID")] = vCore.get(v.get("ICATID"), dZERO) + dAmt
        return {"all": vOut, "core": vCore, "goal": vGoal}
    return cached(("rbc", pUserId, pCode), calc)


def routine_by_category(pDb, pUserId: int, pCode: str, pCore: bool = False) -> dict:
    """Belanja rutin per kategori. pCore=True: tanpa transaksi one-off & tanpa tagihan berulang tiap N bulan
    (untuk rata-rata & usulan batas; tagihan tiap N bulan ditambahkan lewat recur_spread / jadwal).
    Belanja untuk item goal tidak termasuk (lihat goal_by_category)."""
    return dict(_rbc(pDb, pUserId, pCode)["core" if pCore else "all"])


def goal_by_category(pDb, pUserId: int, pCode: str) -> dict:
    """Belanja per kategori yang dibayar untuk item goal (tidak masuk Expense Cap, ditampilkan sebagai catatan)."""
    return dict(_rbc(pDb, pUserId, pCode)["goal"])


def _snapshots(pDb, pUserId: int) -> dict:
    """Semua snapshot user (closing & historis) dibaca sekali per request."""
    return cached(("snaps", pUserId), lambda: {v["VPERIODCD"]: v for v in pDb[sCOL_SNAPS].find({"IUSERID": pUserId})})


def _base_values(pDb, pUserId: int, pCode: str, pGoLiveCode: str | None) -> dict | None:
    """Income / Partner Net / Routine satu periode lampau: snapshot (closing atau historis) atau hitung langsung."""
    # IncomeRegular & RoutineCore (tanpa one-off) untuk rata-rata. Ringkasan sebelum go-live (historis) hanya berisi
    # total, jadi dianggap penghasilan tetap & tanpa one-off. Periode tertutup: total dari snapshot, rincian Regular /
    # one-off dihitung dari transaksinya (transaksi tidak pernah dihapus), sehingga tanda yang diubah belakangan ikut.
    vSnap = _snapshots(pDb, pUserId).get(pCode)
    if vSnap and vSnap.get("BHISTORIC") == "Y" and prd.get_global_config(pDb).get("BUSEHIST", "Y") == "N":
        return None  # Settings: ringkasan sebelum go-live tidak dipakai untuk rata-rata
    if vSnap and vSnap.get("MINCOME") is not None:
        dInc, dRout = to_dec(vSnap.get("MINCOME")), to_dec(vSnap.get("MROUTEXP"))
        if vSnap.get("BHISTORIC") == "Y":
            dReg, dOne, sSrc = dInc, dZERO, "history"
        else:
            vM = period_metrics(pDb, pUserId, pCode)
            dReg, dOne, sSrc = min(dInc, vM["IncomeRegular"]), min(dRout, vM["OneOff"]), "closed"
            # tagihan tiap N bulan: nominal aslinya diganti ÷ N per periode
            dCore = max(dZERO, dRout - dOne - min(dRout - dOne, vM["RecurLumpy"])) + _spread_total(pDb, pUserId, pCode)
            return {"Income": dInc, "IncomeRegular": dReg, "PartnerNet": to_dec(vSnap.get("MPARTNERNET")),
                    "RoutineExpense": dRout, "OneOff": dOne, "RoutineCore": dCore, "Source": sSrc}
        return {"Income": dInc, "IncomeRegular": dReg, "PartnerNet": to_dec(vSnap.get("MPARTNERNET")),
                "RoutineExpense": dRout, "OneOff": dOne, "RoutineCore": dRout - dOne, "Source": sSrc}
    if pGoLiveCode and pCode >= pGoLiveCode:
        vM = period_metrics(pDb, pUserId, pCode)
        dCore = vM["RoutineExpense"] - vM["OneOff"] - vM["RecurLumpy"] + _spread_total(pDb, pUserId, pCode)
        return {"Income": vM["Income"], "IncomeRegular": vM["IncomeRegular"], "PartnerNet": vM["PartnerNet"],
                "RoutineExpense": vM["RoutineExpense"], "OneOff": vM["OneOff"],
                "RoutineCore": dCore, "Source": "recorded"}
    return None


def _spread_total(pDb, pUserId: int, pCode: str) -> Decimal:
    return sum(recur_spread(pDb, pUserId, pCode).values(), dZERO)


def go_live_code(pDb) -> str | None:
    vG = prd.get_global_config(pDb)
    if not vG.get("DGOLIVE"):
        return None
    return prd.ensure_period(pDb, wib_date(vG["DGOLIVE"]))["VPERIODCD"]


def average_surplus(pDb, pUserId: int, pCode: str) -> dict:
    # dipanggil berkali-kali dalam satu request (cap, partner, analyzer, advisor, proyeksi) → dihitung sekali
    return cached(("avg", pUserId, pCode), lambda: _average_surplus(pDb, pUserId, pCode))


def _average_surplus(pDb, pUserId: int, pCode: str) -> dict:
    """Formula F.1-F.3: rata-rata maks. 3 periode LENGKAP terakhir sebelum pCode.
    Periode berjalan (belum selesai) dilewati, sehingga rencana periode depan memakai 3 periode lengkap terakhir."""
    sGoLive = go_live_code(pDb)
    sCur = prd.current_period(pDb)["VPERIODCD"]
    aRows = []
    for k in range(1, nAVG_PERIODS + 3):
        sPrev = prd.add_months(pCode, -k)
        if sPrev >= sCur:
            continue
        vVal = _base_values(pDb, pUserId, sPrev, sGoLive)
        if vVal:
            aRows.append(dict(vVal, Period=sPrev))
        if len(aRows) == nAVG_PERIODS:
            break
    iN = len(aRows)
    if iN == 0:
        return {"Periods": [], "Count": 0, "AvgIncome": None, "AvgRoutine": None, "AvgSurplus": None, "Limited": True,
                "AvgRegular": None, "AvgPartner": None}
    # Rata-rata memakai income TETAP (Regular) dan belanja TANPA one-off: THR / allowance / belanja sekali bayar
    # tidak membuat rata-rata (dan saran tabungan / cicilan) terlihat lebih longgar atau lebih ketat dari biasanya.
    q = Decimal(1)  # rata-rata dibulatkan ke rupiah
    dReg = sum((r["IncomeRegular"] for r in aRows), dZERO) / iN
    dPar = sum((r["PartnerNet"] for r in aRows), dZERO) / iN
    dRout = sum((r["RoutineCore"] for r in aRows), dZERO) / iN
    dInc = dReg + dPar
    return {"Periods": aRows, "Count": iN, "AvgIncome": dInc.quantize(q), "AvgRoutine": dRout.quantize(q),
            "AvgSurplus": (dInc - dRout).quantize(q), "Limited": iN < nAVG_PERIODS,
            "AvgRegular": dReg.quantize(q), "AvgPartner": dPar.quantize(q)}
