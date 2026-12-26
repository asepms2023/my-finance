# =========================
# PERIOD CLOSING - snapshot (BRD 6.7, MYFFAFIN_HISSNAPS)
# Dibuat saat Close untuk Asep, Anti, dan Couple (IUSERID 0). Semua saldo dihitung PER AKHIR PERIODE
# (data bertanggal setelah periode itu tidak ikut), jadi Close yang terlambat beberapa hari tetap benar.
#   MCASH / MCASHLESS : saldo dompet CASH / CASHLESS
#   MGOALBAL          : uang goal yang disimpan di dompet user (sudah termasuk di MCASH/MCASHLESS)
#   MTOTAL            : MCASH + MCASHLESS (goal tidak ditambahkan lagi, sama dengan Overview)
#   MDEBTOUT          : sisa tagihan cicilan + tagihan kartu kredit
#   MNET              : MTOTAL − MDEBTOUT
#   MINCOME, MPARTNERNET, MROUTEXP, MDEBTEXP, MSAVEACT : angka periode (plan_metrics)
#   MSAVEIN, MSAVEUSED : setoran ke tabungan & pemakaian tabungan sesuai rencana (ditampilkan terpisah)
#   MSAVETGT, MEXPCAP : rencana tabungan & Expense Cap periode itu
# =========================
from core.money import dZERO, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date, wib_end_exclusive
from services.budget.budget_service import expense_cap
from services.installment.installment_common import outstanding
from services.budget.plan_metrics import period_metrics
from services.wallet.wallet_asof import init_date
from services.wallet.wallet_service import reserved_by_wallet, wallet_balances

sCOL_SNAPS = "MYFFAFIN_HISSNAPS"
aFIELDS = ("MCASH", "MCASHLESS", "MGOALBAL", "MTOTAL", "MDEBTOUT", "MNET", "MINCOME", "MPARTNERNET",
           "MROUTEXP", "MDEBTEXP", "MSAVEACT", "MSAVETGT", "MEXPCAP", "MSAVEIN", "MSAVEUSED", "MGOALDIR")


def installments_left_at(pDb, pUserId: int, pCode: str, pEndExcl) -> object:
    """Sisa tagihan cicilan per akhir periode:
    sisa sekarang + pembayaran yang terjadi SETELAH periode itu. Kontrak dihitung bila sudah dicatat sebelum
    akhir periode ATAU tagihan pertamanya jatuh tempo di/sebelum periode itu (kontrak yang dicatat belakangan)."""
    aContracts = [c["IINSTLID"] for c in pDb["MYFFAFIN_MSTINSTALLS"].find(
        {"IUSERID": pUserId, "VSTATUS": {"$ne": "CANCELLED"},
         "$or": [{"DCREATED": {"$lt": pEndExcl}}, {"DSTART": {"$lt": pEndExcl}}]}, {"IINSTLID": 1})]
    if not aContracts:
        return dZERO
    aScheds = list(pDb["MYFFAFIN_TXNSCHEDS"].find({"IINSTLID": {"$in": aContracts}, "VSTATUS": "ACTIVE"}))
    vIds = {s["ISCHEDID"] for s in aScheds if s.get("BHISTORIC") != "Y"}
    dLeft = sum((outstanding(s) for s in aScheds), dZERO)
    for p in pDb["MYFFAFIN_TXNPAYMENTS"].find({"ISCHEDID": {"$in": list(vIds)}, "VSTATUS": "VALID",
                                                "VPERIODCD": {"$gt": pCode}}, {"MPAYAMT": 1}):
        dLeft += to_dec(p["MPAYAMT"])
    return dLeft


def user_values(pDb, pUserId: int, pPeriod: dict) -> dict:
    sCode = pPeriod["VPERIODCD"]
    dEndExcl = wib_end_exclusive(wib_date(pPeriod["DEND"]))
    # dompet yang didaftarkan sesudah go-live dianggap sudah ada sejak go-live (wallet_asof.init_date)
    dEndDay = wib_date(pPeriod["DEND"])
    aW = [w for w in pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUserId}) if init_date(pDb, w) <= dEndDay]
    vBal = wallet_balances(pDb, aW, sCode)
    dCash = sum((vBal[w["IWALLETID"]] for w in aW if w["VWALLETTYP"] == "CASH"), dZERO)
    dCashless = sum((vBal[w["IWALLETID"]] for w in aW if w["VWALLETTYP"] == "CASHLESS"), dZERO)
    dCards = sum((-min(dZERO, vBal[w["IWALLETID"]]) for w in aW if w["VWALLETTYP"] == "CREDIT"), dZERO)
    dGoals = sum(reserved_by_wallet(pDb, [w["IWALLETID"] for w in aW], None, sCode).values(), dZERO)
    dDebt = installments_left_at(pDb, pUserId, sCode, dEndExcl) + dCards
    vM = period_metrics(pDb, pUserId, sCode)
    # Cap yang disimpan = Cap yang dilihat user selama periode itu (TERMASUK penalti periode sebelumnya),
    # sama dengan Overview, Budgets & sheet Plan vs Actual. Penalti periode berikutnya tetap dihitung dari
    # Cap sebelum penalti (budget_service.expense_cap) supaya penalti tidak berantai.
    vCap = expense_cap(pDb, pUserId, sCode)
    dTotal = dCash + dCashless
    return {"MCASH": dCash, "MCASHLESS": dCashless, "MGOALBAL": dGoals, "MTOTAL": dTotal, "MDEBTOUT": dDebt,
            "MNET": dTotal - dDebt, "MINCOME": vM["Income"], "MPARTNERNET": vM["PartnerNet"],
            # belanja Cap = rutin + bayar item goal yang melebihi target setor (lihat budget_service.expense_cap)
            "MROUTEXP": vM["RoutineExpense"] + vCap["GoalOver"], "MDEBTEXP": vM["DebtExpense"], "MSAVEACT": vM["Saved"],
            "MSAVETGT": vCap["SaveTarget"] or dZERO, "MEXPCAP": vCap["Cap"],
            "MSAVEIN": vM["Deposited"], "MSAVEUSED": vM["UsedPlanned"], "MGOALDIR": vM["GoalDirect"]}


def build(pDb, pPeriod: dict, pUserIds: list[int]) -> list[dict]:
    """Snapshot per user + couple (IUSERID 0). Belum disimpan."""
    dNow = now_utc()
    aDocs, vCouple = [], {k: dZERO for k in aFIELDS}
    for iUser in pUserIds:
        vVal = user_values(pDb, iUser, pPeriod)
        for k in aFIELDS:
            vCouple[k] += vVal[k]
        aDocs.append((iUser, vVal))
    aDocs.append((0, vCouple))
    return [dict({k: to_d128(v) for k, v in vVal.items()}, VPERIODCD=pPeriod["VPERIODCD"], IUSERID=iUser,
                 BHISTORIC="N", DSNAPPED=dNow) for iUser, vVal in aDocs]


def save(pDb, pDocs: list[dict], pSession=None) -> None:
    for vDoc in pDocs:
        pDb[sCOL_SNAPS].delete_one({"VPERIODCD": vDoc["VPERIODCD"], "IUSERID": vDoc["IUSERID"],
                                    "BHISTORIC": {"$ne": "Y"}}, session=pSession)
        pDb[sCOL_SNAPS].insert_one(dict(vDoc, ISNAPID=next_seq(pDb, "SE_HISSNAPS")), session=pSession)


def has_snapshot(pDb, pCode: str) -> bool:
    return pDb[sCOL_SNAPS].find_one({"VPERIODCD": pCode, "IUSERID": 0, "BHISTORIC": {"$ne": "Y"}}) is not None
