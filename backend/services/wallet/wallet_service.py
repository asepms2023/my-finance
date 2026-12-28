# =========================
# LAYANAN DOMPET (BRD 6.6, 6.13, Formula A FUNCMYFFAFINWALLETBAL)
# - Dompet milik satu user; pasangan hanya bisa melihat
# - Tipe CASH / CASHLESS / CREDIT (kartu kredit, saldo boleh minus = hutang)
# - Archive hanya jika saldo = 0
# =========================

from core.money import dZERO, out, to_dec
from core.reqcache import cached
from core.timeutil import wib_date
from services.period import period_service as prd

sCOL = "MYFFAFIN_MSTWALLETS"
aTYPES = ("CASH", "CASHLESS", "CREDIT")


class WalletError(Exception):
    def __init__(self, nHttp: int, sMessage: str):
        super().__init__(sMessage)
        self.nHttp = nHttp
        self.sMessage = sMessage


# =========================
# FORMULA A - SALDO DOMPET
# Saldo = saldo awal + uang masuk - uang keluar yang benar-benar terjadi
# =========================
aWALLET_EXPENSE = ("MANUAL", "TRFFEE", "RECUR", "SPLIT", "GOALSPEND")


def wallet_balances(vDb, aWallets: list[dict], pUntil: str | None = None) -> dict:
    """Formula A. Dalam satu request GET, dompet yang sama tidak dihitung dua kali (cache per request).
    pUntil = kode periode: saldo per akhir periode itu (dipakai snapshot Period Closing)."""
    aKey = ("wb", tuple(sorted(v["IWALLETID"] for v in aWallets)), pUntil)
    return dict(cached(aKey, lambda: _wallet_balances(vDb, aWallets, pUntil)))


def _wallet_balances(vDb, aWallets: list[dict], pUntil: str | None = None) -> dict:
    """Formula A dalam 4 query (sebelumnya 8): transaksi, transfer, pembayaran cicilan, goal."""
    aIds = [v["IWALLETID"] for v in aWallets]
    vBal = {v["IWALLETID"]: to_dec(v.get("MINITBAL")) for v in aWallets}
    if not aIds:
        return vBal
    vUntil = {"VPERIODCD": {"$lte": pUntil}} if pUntil else {}

    def add(iId, dAmt):
        if iId in vBal:
            vBal[iId] += dAmt

    # 1. Income +, Expense − (sumber yang memakai dompet), Advance −
    for v in vDb["MYFFAFIN_TXNTRANS"].aggregate([
        {"$match": dict(vUntil, IWALLETID={"$in": aIds}, VSTATUS="ACTIVE")},
        {"$group": {"_id": {"w": "$IWALLETID", "t": "$VTRANSTYPE", "s": "$VSOURCE"}, "n": {"$sum": "$MAMOUNT"}}},
    ]):
        k, dAmt = v["_id"], to_dec(v["n"])
        if k["t"] == "INCOME":
            add(k["w"], dAmt)
        elif k["t"] == "EXPENSE" and k.get("s") in aWALLET_EXPENSE:
            add(k["w"], -dAmt)
        elif k["t"] == "ADVANCE":
            add(k["w"], -dAmt)
    # 2. Transfer: tujuan +, asal −
    for v in vDb["MYFFAFIN_TXNTRANSFRS"].find(
            dict(vUntil, VSTATUS="ACTIVE", **{"$or": [{"ITOWLT": {"$in": aIds}}, {"IFROMWLT": {"$in": aIds}}]}),
            {"ITOWLT": 1, "IFROMWLT": 1, "MAMOUNT": 1}):
        dAmt = to_dec(v["MAMOUNT"])
        add(v.get("ITOWLT"), dAmt)
        add(v.get("IFROMWLT"), -dAmt)
    # 3. Pembayaran cicilan −
    for v in vDb["MYFFAFIN_TXNPAYMENTS"].aggregate([
        {"$match": dict(vUntil, IWALLETID={"$in": aIds}, VSTATUS="VALID")},
        {"$group": {"_id": "$IWALLETID", "n": {"$sum": "$MPAYAMT"}}},
    ]):
        add(v["_id"], -to_dec(v["n"]))
    # 4. Goal = transfer ke dompet tabungan (IHOLDWLT). Setoran historis tidak menggeser dompet.
    #    Tarik MOVE: dompet tabungan -> IWALLETID; SPENT dicatat lewat expense GOALSPEND; KEEP tanpa efek.
    for v in vDb["MYFFAFIN_TXNGOALTRXS"].find(
            dict(vUntil, VSTATUS="ACTIVE", **{"$or": [{"IWALLETID": {"$in": aIds}}, {"IHOLDWLT": {"$in": aIds}}]}),
            {"IWALLETID": 1, "IHOLDWLT": 1, "VDIRECTION": 1, "MAMOUNT": 1, "BHISTORIC": 1, "VOUTMODE": 1}):
        dAmt = to_dec(v["MAMOUNT"])
        bHist = v.get("BHISTORIC") == "Y"
        if v["VDIRECTION"] == "IN":
            if not bHist:
                add(v.get("IWALLETID"), -dAmt)
                add(v.get("IHOLDWLT"), dAmt)
        else:
            if v.get("VOUTMODE") == "MOVE":
                add(v.get("IHOLDWLT"), -dAmt)
            if not bHist:
                add(v.get("IWALLETID"), dAmt)
    return vBal


def reserved_by_wallet(pDb, pWalletIds: list[int], pGoalId: int | None = None, pUntil: str | None = None) -> dict:
    """Uang goal yang disimpan di tiap dompet (Σ setor ke dompet itu − Σ tarik dari dompet itu).
    pUntil = kode periode: posisi per akhir periode itu."""
    vOut = {i: dZERO for i in pWalletIds}
    vMatch = {"IHOLDWLT": {"$in": pWalletIds}, "VSTATUS": "ACTIVE"}
    if pUntil:
        vMatch["VPERIODCD"] = {"$lte": pUntil}
    if pGoalId is not None:
        vMatch["IGOALID"] = pGoalId
    for v in pDb["MYFFAFIN_TXNGOALTRXS"].find(vMatch, {"IHOLDWLT": 1, "VDIRECTION": 1, "MAMOUNT": 1}):
        vOut[v["IHOLDWLT"]] += to_dec(v["MAMOUNT"]) * (1 if v["VDIRECTION"] == "IN" else -1)
    return vOut


def has_activity(vDb, iWalletId: int) -> bool:
    """Ada data apa pun (termasuk VOID) yang memakai dompet ini?"""
    for sColl, aFields in [
        ("MYFFAFIN_TXNTRANS", ["IWALLETID"]),
        ("MYFFAFIN_TXNTRANSFRS", ["IFROMWLT", "ITOWLT"]),
        ("MYFFAFIN_TXNPAYMENTS", ["IWALLETID"]),
        ("MYFFAFIN_TXNGOALTRXS", ["IWALLETID", "IHOLDWLT"]),
        ("MYFFAFIN_MSTRECURS", ["IWALLETID", "ITOWLT"]),
    ]:
        if vDb[sColl].find_one({"$or": [{f: iWalletId} for f in aFields]}, {"_id": 1}):
            return True
    return False


# =========================
# TAMPILAN
# =========================
def _public(vW: dict, dBal, bMine: bool, bActivity: bool = False, pReserved=dZERO, pCard=None) -> dict:
    bCredit = vW["VWALLETTYP"] == "CREDIT"
    dLim = to_dec(vW["MCREDITLIM"]) if bCredit and vW.get("MCREDITLIM") is not None else None
    dBlocked = (pCard or {}).get("Blocked", dZERO) if bCredit else dZERO
    dBill = -min(dZERO, dBal) if bCredit else dZERO
    return {
        "WalletId": vW["IWALLETID"],
        "Name": vW["VWALLETNM"],
        "Type": vW["VWALLETTYP"],
        "InitialBalance": out(vW.get("MINITBAL")),
        "OpenDate": wib_date(vW["DOPENDATE"]).isoformat(),
        "CreditLimit": out(vW["MCREDITLIM"]) if vW.get("MCREDITLIM") is not None else None,
        "DueDay": vW.get("IDUEDAY"),
        "IsSavings": vW.get("BSAVINGS") == "Y",
        "Status": vW["VSTATUS"],
        "Balance": out(dBal),
        "Reserved": out(pReserved),
        "Free": out(dBal - pReserved),
        "OverLimit": bool(dLim is not None and dBill + dBlocked > dLim),
        # kartu kredit: limit yang ditahan cicilan kartu & sisa limit (lihat card_limit)
        "InstallBlocked": out(dBlocked) if bCredit else None,
        "InstallCount": (pCard or {}).get("Count", 0) if bCredit else 0,
        "AvailableLimit": out(dLim - dBill - dBlocked) if dLim is not None else None,
        "CanEdit": bMine,
        "HasActivity": bActivity,
    }


def _summary(aRows: list[dict]) -> dict:
    aActive = [v for v in aRows if v["Status"] == "ACTIVE"]
    dLiquid = sum((to_dec(v["Balance"]) for v in aActive if v["Type"] != "CREDIT"), dZERO)
    dCredit = sum((-min(dZERO, to_dec(v["Balance"])) for v in aActive if v["Type"] == "CREDIT"), dZERO)
    dRes = sum((to_dec(v["Reserved"]) for v in aActive), dZERO)
    return {"Liquid": out(dLiquid), "CreditDebt": out(dCredit), "Reserved": out(dRes)}


def list_wallets(vDb, vUser: dict, bIncludeArchived: bool) -> dict:
    vFilter = {} if bIncludeArchived else {"VSTATUS": "ACTIVE"}
    aAll = list(vDb[sCOL].find(vFilter).sort([("IUSERID", 1), ("VWALLETTYP", 1), ("VWALLETNM", 1)]))
    vBal = wallet_balances(vDb, aAll)
    vRes = reserved_by_wallet(vDb, [v["IWALLETID"] for v in aAll])
    vUsers = {v["IUSERID"]: v for v in vDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"})}

    from services.wallet.card_limit import blocked_by_card, unlinked_count  # noqa: PLC0415
    vCard = blocked_by_card(vDb, [v["IWALLETID"] for v in aAll if v["VWALLETTYP"] == "CREDIT"])
    aMine = [_public(v, vBal[v["IWALLETID"]], True, has_activity(vDb, v["IWALLETID"]), vRes[v["IWALLETID"]],
                     vCard.get(v["IWALLETID"]))
             for v in aAll if v["IUSERID"] == vUser["IUSERID"]]
    vPartnerUser = next((v for k, v in vUsers.items() if k != vUser["IUSERID"]), None)
    aPartner = [_public(v, vBal[v["IWALLETID"]], False, False, vRes[v["IWALLETID"]], vCard.get(v["IWALLETID"]))
                for v in aAll
                if vPartnerUser and v["IUSERID"] == vPartnerUser["IUSERID"]]

    vG = prd.get_global_config(vDb)
    return {
        "Mine": aMine,
        "MySummary": _summary(aMine),
        "Partner": {
            "Name": (vPartnerUser.get("VDISPNAME") or vPartnerUser["VUSERNAME"]) if vPartnerUser else None,
            "Wallets": aPartner,
            "Summary": _summary(aPartner),
        },
        "GoLive": wib_date(vG["DGOLIVE"]).isoformat() if vG.get("DGOLIVE") else None,
        "SetupDone": vG.get("BSETUPDONE") == "Y",
        "UnlinkedCardInstallments": unlinked_count(vDb, vUser["IUSERID"]),
    }


# dipindah ke wallet_write.py (file dipecah < 350 baris); diimpor balik agar pemanggil lama tetap jalan
from services.wallet.wallet_write import _clean_fields, _open_date, _own_wallet, _used_by_recurring_expense, create_wallet, set_archived, sync_initial_open_dates, update_wallet  # noqa: E402,F401
