# =========================
# INSTALLMENTS - fungsi bersama: konstanta, nominal & sisa tagihan, Debt Plan (Formula D),
# pengakuan expense cicilan, urutan pembayaran, bunga & biaya aktual (Formula G)
# =========================
import calendar
from datetime import date
from decimal import Decimal

from core.money import dZERO, out, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date, wib_start
from services.period import period_service as prd
from services.transaction.txn_common import TxnError


sCOL_I = "MYFFAFIN_MSTINSTALLS"
sCOL_S = "MYFFAFIN_TXNSCHEDS"
sCOL_P = "MYFFAFIN_TXNPAYMENTS"
sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_W = "MYFFAFIN_MSTWALLETS"

aLIAB = ("PAYLATER", "CREDITCARD", "LOAN", "OTHER")
nMAX_TENOR = 120
nDUE_SOON_DAYS = 3


# =========================
# UTIL
# =========================
def due_date(pYear: int, pMonth: int, pDueDay: int) -> date:
    return date(pYear, pMonth, min(pDueDay, calendar.monthrange(pYear, pMonth)[1]))


def _add_month(pYear: int, pMonth: int, pDelta: int) -> tuple[int, int]:
    nIdx = pYear * 12 + pMonth - 1 + pDelta
    return nIdx // 12, nIdx % 12 + 1


def _golive(pDb) -> date | None:
    vG = prd.get_global_config(pDb)
    return wib_date(vG["DGOLIVE"]) if vG.get("DGOLIVE") else None


def _period_for_due(pDb, pDue: date, pGoLive: date | None) -> str:
    """Jadwal sejak go-live: periode yang memuat tanggal jatuh tempo (dibuat bila perlu).
    Jadwal sebelum go-live: kode periode alami saja (tidak membuat periode historis)."""
    if pGoLive and pDue < pGoLive:
        return prd.natural_code_for(pDue, int(prd.get_global_config(pDb)["ISTARTDAY"]))
    return prd.ensure_period(pDb, pDue)["VPERIODCD"]


def _schedule_dates(pY: int, pM: int, pTenor: int, pDueDay: int) -> list[date]:
    return [due_date(*_add_month(pY, pM, i), pDueDay) for i in range(pTenor)]


def conf_amount(pS: dict) -> Decimal:
    return to_dec(pS.get("MCONFAMT")) if pS.get("VCONFSTAT") == "CONFIRMED" else to_dec(pS.get("MBASEAMT"))


def outstanding(pS: dict) -> Decimal:
    if pS.get("VSTATUS") == "CANCELLED" or pS.get("VPAYSTAT") == "PAID":
        return dZERO
    return conf_amount(pS) - to_dec(pS.get("MPAIDAMT"))


def _pay_status(pPaid: Decimal, pConf: Decimal) -> str:
    return "UNPAID" if pPaid == 0 else ("PARTIAL" if pPaid < pConf else "PAID")


def debt_outstanding(pDb, pUserId: int) -> Decimal:
    """Formula C.7 (bagian cicilan): jadwal belum PAID & tidak CANCELLED."""
    return sum((outstanding(v) for v in pDb[sCOL_S].find(
        {"IUSERID": pUserId, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}})), dZERO)


def debt_typical(pDb, pUserId: int, pPeriod: str) -> Decimal:
    """Cicilan per bulan "yang biasa" untuk menghitung kemampuan (Smart Savings, dana darurat):
    rata-rata cicilan periode ini + 2 periode berikutnya. Membayar lebih awal hanya menggeser uang antar
    periode, jadi rata-ratanya tidak ikut naik turun (berbeda dengan cicilan satu periode saja)."""
    aCodes = [pPeriod, prd.add_months(pPeriod, 1), prd.add_months(pPeriod, 2)]
    return (sum((debt_plan(pDb, pUserId, c) for c in aCodes), dZERO) / 3).quantize(Decimal(1))


def debt_plan(pDb, pUserId: int, pPeriod: str) -> Decimal:
    from core.reqcache import cached
    return cached(("debt_plan", pUserId, pPeriod), lambda: _debt_plan(pDb, pUserId, pPeriod))


def _debt_plan(pDb, pUserId: int, pPeriod: str) -> Decimal:
    """Formula D (revisi): rencana kewajiban per periode.
    - Tagihan berjatuh tempo di periode ini: nominal (Confirm, atau estimasi + buffer ADJUSTMENT)
      dikurangi bagian yang sudah dibayar lebih awal
    - Ditambah pembayaran lebih awal yang dilakukan di periode ini (untuk tagihan periode mana pun)"""
    from core.reqcache import cached
    dBuf = to_dec(prd.get_global_config(pDb).get("NBUFFERPCT"))
    dTotal = dZERO
    # satu query per orang per request (bukan per periode): jadwal aktif & bayar-lebih-awal, disaring di sini
    aS = cached(("debt_scheds", pUserId), lambda: list(pDb[sCOL_S].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE"})))
    aP = cached(("debt_early", pUserId), lambda: list(pDb[sCOL_P].find({"IUSERID": pUserId, "VSTATUS": "VALID", "BEARLY": "Y"})))
    for v in (x for x in aS if x.get("VPERIODCD") == pPeriod):
        if v.get("VCONFSTAT") == "CONFIRMED":
            dEst = to_dec(v["MCONFAMT"])
        elif v.get("VMODE") == "ADJUSTMENT":
            dEst = to_dec(v["MBASEAMT"]) * (1 + dBuf)
        else:
            dEst = to_dec(v["MBASEAMT"])
        dTotal += max(dZERO, dEst - to_dec(v.get("MEARLYPAID")))
    for p in (x for x in aP if x.get("VPERIODCD") == pPeriod):
        dTotal += to_dec(p["MPAYAMT"])
    return dTotal.quantize(Decimal("0.01"))


def _refresh_contract_status(pDb, pId: int) -> None:
    """Kontrak CLOSED otomatis bila semua jadwal aktif sudah PAID (dibuka lagi bila pembayaran di-void)."""
    vC = pDb[sCOL_I].find_one({"IINSTLID": pId})
    if not vC or vC["VSTATUS"] == "CANCELLED":
        return
    bOpen = pDb[sCOL_S].find_one({"IINSTLID": pId, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}})
    sNew = "ACTIVE" if bOpen else "CLOSED"
    if sNew != vC["VSTATUS"]:
        pDb[sCOL_I].update_one({"IINSTLID": pId}, {"$set": {"VSTATUS": sNew, "DUPDATED": now_utc()}})


# =========================
# PENGAKUAN EXPENSE CICILAN (revisi BRD 6.4 & 4.3)
# Tagihan selalu TAMPIL di periode jatuh tempo (VPERIODCD).
# Expense dipecah mengikuti kapan uang keluar:
#   - Setiap pembayaran SEBELUM jatuh tempo -> expense sendiri (VSOURCE = INSTALLPAY) di tanggal & periode bayarnya
#   - Sisa tagihan (belum dibayar, atau dibayar pada/setelah jatuh tempo) -> 1 expense (VSOURCE = INSTALLMENT)
#     di tanggal jatuh tempo, sehingga tagihan telat tetap terhitung di bulannya
# Total semua bagian = nominal Confirm (tidak pernah terhitung dua kali).
# =========================
def _home_period(pDb, pS: dict) -> str:
    dDue = wib_date(pS["DDUEDATE"])
    dGoLive = _golive(pDb)
    if dGoLive and dDue < dGoLive:
        return prd.ensure_period(pDb, dGoLive)["VPERIODCD"]  # overdue sebelum go-live -> periode go-live
    return prd.ensure_period(pDb, dDue)["VPERIODCD"]


def _trans_doc(pS: dict, pC: dict, pUserId: int, pDate: date, pPeriod: str, pAmount: Decimal, pSource: str,
               pNote: str, pPayId: int | None, pDb) -> dict:
    dNow = now_utc()
    return {
        "ITRANSID": next_seq(pDb, "SE_TXNTRANS"), "DTRANSDT": wib_start(pDate), "VPERIODCD": pPeriod,
        "IUSERID": pUserId, "IWALLETID": None, "ICATID": pC["ICATID"], "VTRANSTYPE": "EXPENSE",
        "MAMOUNT": to_d128(pAmount), "VNOTE": pNote, "VSOURCE": pSource, "ISCHEDID": pS["ISCHEDID"], "IPAYID": pPayId,
        "ITRFID": None, "IRECITID": None, "ISPLITID": None, "VSTATUS": "ACTIVE", "VVOIDRSN": None,
        "ICREATEDBY": pUserId, "DCREATED": dNow, "DUPDATED": dNow,
    }


def _sync_recognition(pDb, pSchedId: int, pSession=None) -> None:
    vS = pDb[sCOL_S].find_one({"ISCHEDID": pSchedId}, session=pSession)
    if not vS or vS.get("BHISTORIC") == "Y" or vS["VSTATUS"] != "ACTIVE":
        return
    vC = pDb[sCOL_I].find_one({"IINSTLID": vS["IINSTLID"]}, session=pSession)
    dDue = wib_date(vS["DDUEDATE"])
    dGoLive = _golive(pDb)
    sHome = _home_period(pDb, vS)
    sLabel = f"{vC['VPROVIDER']} {vS['ISEQNO']}/{vC['ITENOR']}"

    aPays = list(pDb[sCOL_P].find({"ISCHEDID": pSchedId, "VSTATUS": "VALID"}, session=pSession).sort("DPAYDATE", 1))
    aEarly = [p for p in aPays if wib_date(p["DPAYDATE"]) < dDue]
    vEarlyIds = {p["IPAYID"] for p in aEarly}
    pDb[sCOL_P].update_many({"ISCHEDID": pSchedId}, {"$set": {"BEARLY": "N"}}, session=pSession)
    if vEarlyIds:
        pDb[sCOL_P].update_many({"IPAYID": {"$in": list(vEarlyIds)}}, {"$set": {"BEARLY": "Y"}}, session=pSession)
    dEarly = sum((to_dec(p["MPAYAMT"]) for p in aEarly), dZERO)

    pDb[sCOL_S].update_one({"ISCHEDID": pSchedId}, {"$set": {
        "VPERIODCD": sHome, "DRECOGDT": vS["DDUEDATE"],
        "MEARLYPAID": to_d128(dEarly), "BEARLYPAY": "Y" if dEarly > 0 else "N"}}, session=pSession)

    # Bagian expense yang seharusnya ada
    aWant = []  # (IPAYID|None, tanggal, periode, nominal, sumber, catatan)
    if vS.get("VCONFSTAT") == "CONFIRMED":
        for p in aEarly:
            dPay = wib_date(p["DPAYDATE"])
            aWant.append((p["IPAYID"], max(dPay, dGoLive) if dGoLive else dPay, p["VPERIODCD"],
                          to_dec(p["MPAYAMT"]), "INSTALLPAY",
                          f"{sLabel} · paid early, due {dDue.strftime('%d %b %Y')}"))
        dRest = to_dec(vS["MCONFAMT"]) - dEarly
        if dRest > 0:
            aWant.append((None, max(dDue, dGoLive) if dGoLive else dDue, sHome, dRest, "INSTALLMENT",
                          sLabel + (" · remaining after early payment" if dEarly > 0 else "")))

    # Samakan dengan expense yang ada (ubah di tempat; yang tidak dipakai di-VOID)
    aHave = list(pDb[sCOL_T].find({"ISCHEDID": pSchedId, "VSOURCE": {"$in": ["INSTALLMENT", "INSTALLPAY"]},
                                   "VSTATUS": "ACTIVE"}, session=pSession))
    aUsed = set()
    iMainTrans = None
    for iPayId, dDate, sPeriod, dAmt, sSource, sNote in aWant:
        vMatch = next((t for t in aHave if t["ITRANSID"] not in aUsed and t["VSOURCE"] == sSource
                       and (sSource == "INSTALLMENT" or t.get("IPAYID") == iPayId)), None)
        vSet = {"DTRANSDT": wib_start(dDate), "VPERIODCD": sPeriod, "MAMOUNT": to_d128(dAmt), "VNOTE": sNote,
                "IPAYID": iPayId, "DUPDATED": now_utc()}
        if vMatch:
            aUsed.add(vMatch["ITRANSID"])
            pDb[sCOL_T].update_one({"ITRANSID": vMatch["ITRANSID"]}, {"$set": vSet}, session=pSession)
            iTid = vMatch["ITRANSID"]
        else:
            vDoc = _trans_doc(vS, vC, vS["IUSERID"], dDate, sPeriod, dAmt, sSource, sNote, iPayId, pDb)
            pDb[sCOL_T].insert_one(vDoc, session=pSession)
            iTid = vDoc["ITRANSID"]
        if sSource == "INSTALLMENT" or iMainTrans is None:
            iMainTrans = iTid
    for t in aHave:
        if t["ITRANSID"] not in aUsed:
            pDb[sCOL_T].update_one({"ITRANSID": t["ITRANSID"]}, {"$set": {
                "VSTATUS": "VOID", "VVOIDRSN": "Recalculated from payments", "DVOIDED": now_utc()}}, session=pSession)
    if iMainTrans:
        pDb[sCOL_S].update_one({"ISCHEDID": pSchedId}, {"$set": {"ITRANSID": iMainTrans}}, session=pSession)


# =========================
# TAMPILAN
# =========================
def _next_unpaid_seq(pDb, pInstlIds: list[int]) -> dict:
    """Nomor cicilan aktif terkecil yang belum PAID, per kontrak (cicilan harus dibayar berurutan)."""
    vOut = {}
    for v in pDb[sCOL_S].find({"IINSTLID": {"$in": pInstlIds}, "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"}},
                              {"IINSTLID": 1, "ISEQNO": 1}):
        if v["IINSTLID"] not in vOut or v["ISEQNO"] < vOut[v["IINSTLID"]]:
            vOut[v["IINSTLID"]] = v["ISEQNO"]
    return vOut


def _assert_in_order(pDb, pS: dict) -> None:
    vPrev = pDb[sCOL_S].find_one({"IINSTLID": pS["IINSTLID"], "VSTATUS": "ACTIVE", "VPAYSTAT": {"$ne": "PAID"},
                                  "ISEQNO": {"$lt": pS["ISEQNO"]}}, sort=[("ISEQNO", 1)])
    if vPrev:
        vC = pDb[sCOL_I].find_one({"IINSTLID": pS["IINSTLID"]})
        raise TxnError(409, f"Pay installment {vPrev['ISEQNO']}/{vC['ITENOR']} first (installments are paid in order)")


# =========================
# FORMULA G - BUNGA & BIAYA AKTUAL (FUNCMYFFAFININTEREST)
# =========================
def interest_info(pC: dict, pScheds: list[dict]) -> dict | None:
    dBase = to_dec(pC["MBASEAMT"])
    nTenor = pC["ITENOR"]
    aActive = [v for v in pScheds if v["VSTATUS"] == "ACTIVE"]
    dAdjTot = sum((to_dec(v.get("MDIFFAMT")) for v in aActive
                   if v.get("VCONFSTAT") == "CONFIRMED" and v.get("BHISTORIC") != "Y"), dZERO)
    aHist = [v for v in aActive if v.get("BHISTORIC") == "Y"]
    dHistAdj = (to_dec(pC["MHISTPAID"]) - sum((to_dec(v["MBASEAMT"]) for v in aHist), dZERO)) \
        if pC.get("MHISTPAID") is not None else dZERO
    vOut = {"AdjustmentTotal": out(dAdjTot + dHistAdj), "HistoryAdjustment": out(dHistAdj)}
    if pC.get("MPRINCIPAL") is None:
        return vOut
    dPrin = to_dec(pC["MPRINCIPAL"])
    if dPrin <= 0:
        return vOut
    dPokok = dPrin / nTenor
    dIntMo = dBase - dPokok
    dIntTot = dBase * nTenor - dPrin
    dProj = sum((conf_amount(v) for v in aActive), dZERO) + dHistAdj - dPrin
    q = Decimal("0.01")
    vOut.update({
        "PrincipalPerMonth": out(dPokok.quantize(q)), "InterestPerMonth": out(dIntMo.quantize(q)),
        "InterestTotal": out(dIntTot.quantize(q)),
        "RatePerMonthPct": out((dIntMo / dPrin * 100).quantize(q)),
        "RateTotalPct": out((dIntTot / dPrin * 100).quantize(q)),
        "ProjectedCost": out(dProj.quantize(q)), "ProjectedCostPct": out((dProj / dPrin * 100).quantize(q)),
        "TotalToPay": out(dBase * nTenor),
        "LowInstallment": dBase < dPokok,
    })
    return vOut
