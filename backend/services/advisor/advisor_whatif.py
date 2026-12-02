# =========================
# WHAT-IF SIMULATOR & CASH COVERAGE (Formula G)
# Input: total pinjaman / harga barang, tenor 1-120, cicilan per bulan (sudah termasuk bunga), mode, bulan mulai.
# Bunga dihitung dari selisih; PASS/OVER per bulan terhadap Safe Limit (Formula F).
# =========================
import calendar
from datetime import date
from decimal import Decimal

from core.money import MoneyError, dZERO, out, parse_amount, to_dec
from core.timeutil import today_wib, wib_date
from services.period import period_service as prd
from services.advisor.advisor_service import SafeLimitCalc, emergency_fund, label_map, money_now
from services.installment.installment_common import outstanding
from services.transaction.txn_common import TxnError
from services.wallet.wallet_service import wallet_balances

nMAX_TENOR = 120
q = Decimal("0.01")


def _next_payday(pPayDay: int, pToday: date) -> date:
    """Gajian berikutnya (hari ini atau sesudahnya); tanggal dipotong ke akhir bulan bila perlu."""
    nY, nM = pToday.year, pToday.month
    for _ in range(2):
        dPay = date(nY, nM, min(pPayDay, calendar.monthrange(nY, nM)[1]))
        if dPay >= pToday:
            return dPay
        nY, nM = (nY + 1, 1) if nM == 12 else (nY, nM + 1)
    return dPay


def interest(pPrincipal: Decimal, pTenor: int, pInstall: Decimal) -> dict:
    dPokok = pPrincipal / pTenor
    dIntMo = pInstall - dPokok
    dIntTot = pInstall * pTenor - pPrincipal
    return {"PrincipalPerMonth": out(dPokok.quantize(q)), "InterestPerMonth": out(dIntMo.quantize(q)),
            "InterestTotal": out(dIntTot.quantize(q)), "TotalToPay": out((pInstall * pTenor).quantize(q)),
            "RatePerMonthPct": out((dIntMo / pPrincipal * 100).quantize(q)) if pPrincipal > 0 else None,
            "RateTotalPct": out((dIntTot / pPrincipal * 100).quantize(q)) if pPrincipal > 0 else None,
            "LowInstallment": pInstall < dPokok}


def cash_coverage(pDb, pUser: dict, pInstall: Decimal, pFirstDue: date | None) -> dict:
    """G.7: cukupkah uang di rekening sampai gajian berikutnya?"""
    iMe = pUser["IUSERID"]
    vMe = pDb["MYFFAFIN_MSTCONFIGS"].find_one({"IUSERID": iMe}) or {}
    dToday = today_wib()
    dPay = _next_payday(int(vMe.get("IPAYDAY") or 28), dToday)
    aW = list(pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": iMe, "VSTATUS": "ACTIVE"}))
    vBal = wallet_balances(pDb, aW)
    dCash = sum((vBal[w["IWALLETID"]] for w in aW if w["VWALLETTYP"] == "CASHLESS"), dZERO)
    dBills = dZERO
    for v in pDb["MYFFAFIN_TXNSCHEDS"].find({"IUSERID": iMe, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}}):
        if wib_date(v["DDUEDATE"]) < dPay:
            dBills += outstanding(v)
    dNew = pInstall if (pFirstDue is None or pFirstDue < dPay) else dZERO
    dCards = dZERO
    for w in aW:
        if w["VWALLETTYP"] == "CREDIT" and w.get("IDUEDAY"):
            dDue = _next_payday(int(w["IDUEDAY"]), dToday)  # jatuh tempo kartu berikutnya
            if dDue < dPay:
                dCards += -min(dZERO, vBal[w["IWALLETID"]])
    dCover = dCash - dBills - dNew - dCards
    return {"NextPayday": dPay.isoformat(), "Cashless": out(dCash), "BillsBeforePayday": out(dBills),
            "NewInstallment": out(dNew), "CardBillsBeforePayday": out(dCards), "Cover": out(dCover),
            "Ok": dCover >= 0}


def what_if(pDb, pUser: dict, pIn: dict) -> dict:
    try:
        dPrincipal = parse_amount(pIn.get("principal"), "Loan / price")
        dInstall = parse_amount(pIn.get("installment"), "Installment per month")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    try:
        nTenor = int(pIn.get("tenor") or 0)
    except (TypeError, ValueError):
        nTenor = 0
    if dPrincipal <= 0 or dInstall <= 0:
        raise TxnError(422, "Loan / price and installment must be greater than 0")
    if not 1 <= nTenor <= nMAX_TENOR:
        raise TxnError(422, f"Tenor must be 1-{nMAX_TENOR} months")
    sMode = str(pIn.get("mode") or "FLAT").upper()
    if sMode not in ("FLAT", "ADJUSTMENT"):
        raise TxnError(422, "Mode must be FLAT or ADJUSTMENT")

    vCalc = SafeLimitCalc(pDb, pUser["IUSERID"])
    sStart = str(pIn.get("startPeriod") or vCalc.sCur)
    if len(sStart) != 7 or sStart < vCalc.sCur:
        raise TxnError(422, "Start month must be this period or later")
    dBuf = to_dec(prd.get_global_config(pDb).get("NBUFFERPCT"))
    dPlan = (dInstall * (1 + dBuf) if sMode == "ADJUSTMENT" else dInstall).quantize(q)

    aMonths, nOver, dWorst, dExisting = [], 0, None, dZERO
    for m in range(nTenor):
        sCode = prd.add_months(sStart, m)
        v = vCalc.at(sCode)
        dDiff = v["SafeLimit"] - dPlan
        # cicilan lama yang sudah melebihi plafon di bulan itu juga harus ditutup dari uang yang ada
        dExisting += max(dZERO, v["DebtPlan"] + v["Penalty"] - v["Ceiling"])
        if dDiff < 0:
            nOver += 1
        dWorst = dDiff if dWorst is None or dDiff < dWorst else dWorst
        aMonths.append({"No": m + 1, "Period": sCode, "SafeLimit": out(v["SafeLimit"]), "Plan": out(dPlan),
                        "Diff": out(dDiff), "Status": "PASS" if dDiff >= 0 else "OVER"})
    # Kekurangan selama tenor yang harus ditutup dari uang yang sudah ada (bukan dari gaji bulanan):
    #   cicilan BARU yang melebihi Safe Limit + cicilan LAMA yang sudah melebihi plafon di bulan-bulan yang sama.
    # Dibandingkan dengan uang bebas sekarang (dompet − uang goal − tagihan periode ini − kartu kredit).
    dShort = sum((-to_dec(r["Diff"]) for r in aMonths if r["Status"] == "OVER"), dZERO)
    dNeed = dShort + dExisting
    dFree = money_now(pDb, pUser)["FreeCash"] if dShort > 0 else None
    vLabels = label_map(pDb, [r["Period"] for r in aMonths])
    for r in aMonths:
        r["Label"] = vLabels[r["Period"]]
    aFirstOver = [r for r in aMonths if r["Status"] == "OVER"]

    vCover = None
    if sStart == vCalc.sCur:
        dFirst = None
        if pIn.get("firstDueDate"):
            try:
                dFirst = date.fromisoformat(str(pIn["firstDueDate"]))
            except ValueError:
                raise TxnError(422, "First due date is invalid") from None
        vCover = cash_coverage(pDb, pUser, dPlan, dFirst)

    return {
        "Interest": interest(dPrincipal, nTenor, dInstall), "PlanPerMonth": out(dPlan), "Mode": sMode,
        "Safe": nOver == 0, "OverMonths": nOver, "WorstDiff": out(dWorst),
        "FirstOver": aFirstOver[0]["Label"] if aFirstOver else None,
        "LongTerm": nTenor > 12, "HasData": vCalc.vAvg["Count"] > 0, "Limited": vCalc.vAvg["Limited"],
        "Months": aMonths, "Cover": vCover,
        "Fallback": {"Shortfall": out(dShort), "Existing": out(dExisting), "Need": out(dNeed),
                     "FreeCash": out(dFree), "Ok": dFree >= dNeed}
        if dFree is not None else None, "Emergency": emergency_fund(pDb, pUser, vCalc.vAvg["AvgRoutine"]),
    }
