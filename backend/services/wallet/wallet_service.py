# =========================
# LAYANAN DOMPET (BRD 6.6, 6.13, Formula A FUNCMYFFAFINWALLETBAL)
# - Dompet milik satu user; pasangan hanya bisa melihat
# - Tipe CASH / CASHLESS / CREDIT (kartu kredit, saldo boleh minus = hutang)
# - Archive hanya jika saldo = 0
# =========================
import re
from datetime import date

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.reqcache import cached
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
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


# =========================
# VALIDASI INPUT
# =========================
def _clean_fields(vDb, vUser: dict, vIn: dict, iSelfId: int | None) -> dict:
    sName = " ".join(str(vIn.get("name") or "").split())
    if not 1 <= len(sName) <= 40:
        raise WalletError(422, "Wallet name must be 1-40 characters")
    if vDb[sCOL].find_one({"IUSERID": vUser["IUSERID"], "VSTATUS": "ACTIVE",
                           "VWALLETNM": {"$regex": f"^{re.escape(sName)}$", "$options": "i"},
                           "IWALLETID": {"$ne": iSelfId}}):
        raise WalletError(409, "You already have an active wallet with this name")

    sType = str(vIn.get("type") or "").upper()
    if sType not in aTYPES:
        raise WalletError(422, "Type must be CASH, CASHLESS or CREDIT")

    try:
        dInit = parse_amount(vIn.get("initialBalance", 0), "Initial balance", bAllowNegative=True)
        dLimit = None
        if sType == "CREDIT" and vIn.get("creditLimit") not in (None, ""):
            dLimit = parse_amount(vIn["creditLimit"], "Credit limit")
    except MoneyError as vErr:
        raise WalletError(422, str(vErr)) from None

    if sType == "CREDIT" and dInit > 0:
        raise WalletError(422, "Credit card initial balance must be 0 or negative (current bill)")
    if sType != "CREDIT" and dInit < 0:
        raise WalletError(422, "Initial balance cannot be negative")

    nDueDay = None
    if sType == "CREDIT" and vIn.get("dueDay") not in (None, ""):
        nDueDay = int(vIn["dueDay"])
        if not 1 <= nDueDay <= 31:
            raise WalletError(422, "Payment due day must be 1-31")

    # Dompet tabungan: tidak muncul untuk Expense (kecuali Bank Fee), split, cicilan, recurring expense
    bSavings = bool(vIn.get("isSavings")) and sType != "CREDIT"
    if bSavings and iSelfId and _used_by_recurring_expense(vDb, iSelfId):
        raise WalletError(409, "This wallet pays an active recurring expense. Change that recurring item first, "
                               "then mark the wallet as savings")
    return {"VWALLETNM": sName, "VWALLETTYP": sType, "MINITBAL": to_d128(dInit),
            "MCREDITLIM": to_d128(dLimit) if dLimit is not None else None, "IDUEDAY": nDueDay,
            "BSAVINGS": "Y" if bSavings else "N"}


def _used_by_recurring_expense(vDb, iWalletId: int) -> bool:
    return bool(vDb["MYFFAFIN_MSTRECURS"].find_one({"IWALLETID": iWalletId, "VTRANSTYPE": "EXPENSE",
                                                     "BACTIVE": "Y"}, {"_id": 1}))


def _open_date(vDb, sOpenDate: str | None) -> date:
    vG = prd.get_global_config(vDb)
    if not vG.get("DGOLIVE"):
        raise WalletError(409, "Set the start date first (Users & Settings → Initial Setup)")
    dGoLive = wib_date(vG["DGOLIVE"])
    # Sebelum Finish Setup semua dompet dibuka pada tanggal go-live (BRD 6.10 langkah 2)
    if vG.get("BSETUPDONE") != "Y":
        return dGoLive
    if not sOpenDate:
        return max(dGoLive, today_wib())
    try:
        dOpen = date.fromisoformat(sOpenDate)
    except ValueError:
        raise WalletError(422, "Open date is invalid") from None
    if dOpen < dGoLive or dOpen > today_wib():
        raise WalletError(422, f"Open date must be between the start date ({dGoLive}) and today")
    return dOpen


# =========================
# CRUD
# =========================
def _own_wallet(vDb, vUser: dict, iWalletId: int) -> dict:
    vW = vDb[sCOL].find_one({"IWALLETID": iWalletId})
    if not vW:
        raise WalletError(404, "Wallet not found")
    if vW["IUSERID"] != vUser["IUSERID"]:
        raise WalletError(403, "You can only change your own wallets")
    return vW


def create_wallet(vDb, vUser: dict, vIn: dict) -> dict:
    vFields = _clean_fields(vDb, vUser, vIn, None)
    dOpen = _open_date(vDb, vIn.get("openDate"))
    dNow = now_utc()
    vDoc = dict(vFields, IWALLETID=next_seq(vDb, "SE_MSTWALLETS"), IUSERID=vUser["IUSERID"],
                DOPENDATE=wib_start(dOpen), VSTATUS="ACTIVE", DCREATED=dNow, DUPDATED=dNow)
    vDb[sCOL].insert_one(vDoc)
    write_audit(vDb, vUser["IUSERID"], "WALLET_CREATED", "WALLET", vDoc["IWALLETID"],
                {"Name": vDoc["VWALLETNM"], "Type": vDoc["VWALLETTYP"], "Initial": str(to_dec(vDoc["MINITBAL"]))})
    return vDoc


def update_wallet(vDb, vUser: dict, iWalletId: int, vIn: dict) -> None:
    vW = _own_wallet(vDb, vUser, iWalletId)
    if vW["VSTATUS"] != "ACTIVE":
        raise WalletError(409, "Restore the wallet before editing")
    vFields = _clean_fields(vDb, vUser, vIn, iWalletId)

    bLocked = has_activity(vDb, iWalletId)
    if bLocked and vFields["VWALLETTYP"] != vW["VWALLETTYP"]:
        raise WalletError(409, "Type cannot be changed once the wallet has transactions")
    sReason = None
    if bLocked and to_dec(vFields["MINITBAL"]) != to_dec(vW["MINITBAL"]):
        # Koreksi saldo awal (salah ketik): wajib alasan & periode tanggal buka masih OPEN
        sReason = " ".join(str(vIn.get("reason") or "").split())
        if len(sReason) < 3:
            raise WalletError(422, "Reason is required to correct the initial balance of a wallet with transactions")
        try:
            prd.assert_date_writable(vDb, wib_date(vW["DOPENDATE"]))
        except prd.PeriodError as vErr:
            raise WalletError(409, f"Initial balance cannot be corrected: {vErr.sMessage}") from None

    vDiff = {}
    for sKey, vVal in vFields.items():
        vOld = vW.get(sKey)
        bSame = (to_dec(vOld) == to_dec(vVal)) if sKey.startswith("M") and vOld is not None and vVal is not None \
            else vOld == vVal
        if not bSame:
            vDiff[sKey] = [str(to_dec(vOld)) if sKey.startswith("M") and vOld is not None else vOld,
                           str(to_dec(vVal)) if sKey.startswith("M") and vVal is not None else vVal]
    if not vDiff:
        return
    if sReason:
        vDiff["Reason"] = sReason
    vDb[sCOL].update_one({"IWALLETID": iWalletId}, {"$set": dict(vFields, DUPDATED=now_utc())})
    write_audit(vDb, vUser["IUSERID"], "WALLET_UPDATED", "WALLET", iWalletId, vDiff)


def set_archived(vDb, vUser: dict, iWalletId: int, bArchive: bool) -> None:
    vW = _own_wallet(vDb, vUser, iWalletId)
    if bArchive:
        if vW["VSTATUS"] == "ARCHIVED":
            return
        dRes = reserved_by_wallet(vDb, [iWalletId])[iWalletId]
        if dRes != 0:
            sRp = f"Rp {out(dRes):,}".replace(",", ".")
            raise WalletError(409, f"{sRp} of savings goals is kept here. Withdraw it to another wallet first.")
        dBal = wallet_balances(vDb, [vW])[iWalletId]
        if dBal != 0:
            sRp = f"Rp {abs(out(dBal)):,}".replace(",", ".")
            if vW["VWALLETTYP"] == "CREDIT" and dBal < 0:
                raise WalletError(409, f"This card still has an unpaid bill of {sRp}. Pay it off first "
                                       "(Transfer from your bank to this card), then archive.")
            raise WalletError(409, f"Balance must be 0 to archive (now {sRp}). Move the rest with a Transfer first.")
        if vDb["MYFFAFIN_MSTRECURS"].find_one({"$or": [{"IWALLETID": iWalletId}, {"ITOWLT": iWalletId}],
                                               "VSTATUS": "ACTIVE"}):
            raise WalletError(409, "This wallet is used by an active recurring transaction")
    else:
        if vW["VSTATUS"] == "ACTIVE":
            return
        _clean_fields(vDb, vUser, {"name": vW["VWALLETNM"], "type": vW["VWALLETTYP"],
                                   "initialBalance": str(to_dec(vW["MINITBAL"]))}, iWalletId)
    sStatus = "ARCHIVED" if bArchive else "ACTIVE"
    vDb[sCOL].update_one({"IWALLETID": iWalletId}, {"$set": {"VSTATUS": sStatus, "DUPDATED": now_utc()}})
    write_audit(vDb, vUser["IUSERID"], "WALLET_ARCHIVED" if bArchive else "WALLET_RESTORED", "WALLET", iWalletId)


def sync_initial_open_dates(vDb, dOldGoLive, dNewGoLive, vSession=None) -> None:
    """Sebelum Finish Setup: dompet yang dibuka pada go-live lama ikut pindah ke go-live baru."""
    if dOldGoLive is None or dNewGoLive is None:
        return
    vDb[sCOL].update_many({"DOPENDATE": dOldGoLive}, {"$set": {"DOPENDATE": dNewGoLive}}, session=vSession)
