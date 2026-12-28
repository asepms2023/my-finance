# =========================
# DOMPET - buat, ubah, arsipkan dompet & sinkron tanggal buka saat tanggal mulai pakai berubah
# Dipecah dari wallet_service.py (< 350 baris per file)
# =========================
import re
from datetime import date
from core.audit import write_audit
from core.money import MoneyError, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date, wib_start
from services.period import period_service as prd
from services.wallet.wallet_service import WalletError, aTYPES, has_activity, reserved_by_wallet, sCOL, wallet_balances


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
