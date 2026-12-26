# =========================
# PILIHAN FORM INCOME & EXPENSE (/api/transactions/options)
# - Dompet aktif milik user + saldo; LastWalletId = dompet transaksi manual terakhir (dipilih otomatis)
# - Kategori: yang paling sering dipakai 90 hari terakhir tampil paling atas (Frequent = True, maks. 5 per jenis)
# - CurrentPeriod: periode hari ini, untuk peringatan tanggal di form
# =========================
from datetime import timedelta

from core.money import out
from core.timeutil import today_wib, wib_date, wib_start
from services.period import period_service as prd
from services.wallet.wallet_service import wallet_balances
from services.transaction.txn_common import partner_of

sCOL = "MYFFAFIN_TXNTRANS"
sCOL_W = "MYFFAFIN_MSTWALLETS"
sCOL_C = "MYFFAFIN_MSTCATEGRS"
nFREQ_DAYS = 90
nFREQ_MAX = 5
aFREQ_SOURCES = ["MANUAL", "RECUR", "SPLIT"]  # dipilih sendiri oleh user


def categories(pDb) -> list[dict]:
    return [{"CategoryId": v["ICATID"], "Name": v["VCATNM"], "Type": v["VCATTYPE"], "Refund": v.get("BREFUND") == "Y"}
            for v in pDb[sCOL_C].find({"BACTIVE": "Y"}).sort([("VCATTYPE", 1), ("VCATNM", 1)])]


def _usage(pDb, pUserId: int) -> dict:
    """{ICATID: jumlah transaksi} milik user dalam nFREQ_DAYS hari terakhir."""
    dFrom = wib_start(today_wib() - timedelta(days=nFREQ_DAYS))
    vCount = {}
    for v in pDb[sCOL].find({"IUSERID": pUserId, "VSTATUS": "ACTIVE", "VSOURCE": {"$in": aFREQ_SOURCES},
                             "DTRANSDT": {"$gte": dFrom}}, {"ICATID": 1}):
        vCount[v.get("ICATID")] = vCount.get(v.get("ICATID"), 0) + 1
    return vCount


def _sorted_categories(pDb, pUserId: int) -> list[dict]:
    vCount = _usage(pDb, pUserId)
    aAll = [v for v in categories(pDb) if v["Type"] != "DEBT"]
    aOut = []
    for sType in ("EXPENSE", "INCOME"):
        aType = [v for v in aAll if v["Type"] == sType]
        aFreq = sorted((v for v in aType if vCount.get(v["CategoryId"])),
                       key=lambda v: (-vCount[v["CategoryId"]], v["Name"]))[:nFREQ_MAX]
        vFreqIds = {v["CategoryId"] for v in aFreq}
        aOut += [dict(v, Frequent=True) for v in aFreq]
        aOut += [dict(v, Frequent=False) for v in aType if v["CategoryId"] not in vFreqIds]
    return aOut


def _last_wallet(pDb, pUserId: int, pActiveIds: set) -> int | None:
    for v in pDb[sCOL].find({"IUSERID": pUserId, "VSOURCE": "MANUAL", "VSTATUS": "ACTIVE",
                             "IWALLETID": {"$in": list(pActiveIds)}},
                            {"IWALLETID": 1}).sort([("DCREATED", -1)]).limit(1):
        return v["IWALLETID"]
    return None


def form_options(pDb, pUser: dict) -> dict:
    vG = prd.get_global_config(pDb)
    aW = list(pDb[sCOL_W].find({"IUSERID": pUser["IUSERID"], "VSTATUS": "ACTIVE"}).sort("VWALLETNM", 1))
    vBal = wallet_balances(pDb, aW)
    vCur = prd.current_period(pDb)
    return {
        "Wallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Type": v["VWALLETTYP"],
                     "IsSavings": v.get("BSAVINGS") == "Y",
                     "Balance": out(vBal[v["IWALLETID"]]), "OpenDate": wib_date(v["DOPENDATE"]).isoformat()}
                    for v in aW],
        "Categories": _sorted_categories(pDb, pUser["IUSERID"]),
        "LastWalletId": _last_wallet(pDb, pUser["IUSERID"], {v["IWALLETID"] for v in aW}),
        "PartnerName": (lambda p: (p.get("VDISPNAME") or p["VUSERNAME"]) if p else None)(partner_of(pDb, pUser)),
        "CurrentPeriod": {"Code": vCur["VPERIODCD"], "Label": vCur.get("VLABEL"),
                          "Start": wib_date(vCur["DSTART"]).isoformat(), "End": wib_date(vCur["DEND"]).isoformat()},
        "GoLive": wib_date(vG["DGOLIVE"]).isoformat() if vG.get("DGOLIVE") else None,
    }
