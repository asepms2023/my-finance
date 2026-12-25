# =========================
# SUMBER UANG KELUAR (expense, transfer, bayar cicilan)
# - Uang tidak boleh keluar melebihi saldo dompet asal (kecuali kartu kredit, yang memang berupa hutang)
# - Dompet bersaldo 0 (atau minus) tidak bisa dipakai sama sekali
# - Bila satu dompet tidak cukup, sisanya boleh dibayar dari dompet lain (pParts); dompet bersaldo 0 tidak bisa ikut
#   Dompet utama membayar Total − Σ bagian dompet lain.
# =========================
from decimal import Decimal

from core.money import MoneyError, dZERO, out, parse_amount
from services.transaction.txn_common import TxnError
from services.wallet.wallet_service import reserved_by_wallet, wallet_balances

nMAX_PARTS = 3


def _rp(pValue) -> str:
    return "Rp " + f"{out(pValue):,.0f}".replace(",", ".")


def available(pDb, pW: dict, pRelease: Decimal = dZERO) -> Decimal:
    """Saldo yang bisa dipakai: saldo sekarang + nominal lama yang dilepas (saat transaksi diubah)."""
    return wallet_balances(pDb, [pW])[pW["IWALLETID"]] + pRelease


def assert_enough(pDb, pW: dict, pAmount: Decimal, pRelease: Decimal = dZERO) -> None:
    if pW["VWALLETTYP"] == "CREDIT":
        return
    dAvail = available(pDb, pW, pRelease)
    if dAvail <= 0:
        raise TxnError(422, f"{pW['VWALLETNM']} has no balance ({_rp(dAvail)}). Choose another wallet.")
    if pAmount > dAvail:
        raise TxnError(422, f"Not enough balance in {pW['VWALLETNM']}: available {_rp(dAvail)}, "
                            f"short {_rp(pAmount - dAvail)}. Choose another wallet or pay the rest from another wallet.")


# =========================
# DOMPET TABUNGAN (BSAVINGS = "Y")
# - Tidak bisa untuk belanja, split, cicilan, recurring expense: uang tabungan dibelanjakan lewat
#   Savings Goals -> Withdraw -> Spent agar saldo goal tetap cocok.
# - Pengecualian: Expense kategori "Bank Fee" (biaya admin, pajak bunga) dan hanya dari uang yang belum diberi
#   label goal. Pemasukan (bunga) tetap boleh.
# =========================
sBANK_FEE = "Bank Fee"


def is_savings(pW: dict) -> bool:
    return pW.get("BSAVINGS") == "Y"


def assert_not_savings(pW: dict) -> None:
    if is_savings(pW):
        raise TxnError(422, f"{pW['VWALLETNM']} is a savings wallet. Move the money to a spending wallet first "
                            "(Transfers), or spend it from Savings Goals (Withdraw → Spent).")


def assert_savings_expense(pDb, pW: dict, pCat: dict, pAmount: Decimal, pRelease: Decimal = dZERO) -> None:
    """Expense dari dompet tabungan: hanya Bank Fee, dan tidak boleh memakai uang yang sudah diberi label goal."""
    if not is_savings(pW):
        return
    if pCat.get("VCATNM") != sBANK_FEE:
        raise TxnError(422, f"{pW['VWALLETNM']} is a savings wallet: only {sBANK_FEE} (admin fee, interest tax) can be "
                            "recorded here. To spend savings, use Savings Goals → Withdraw → Spent.")
    iId = pW["IWALLETID"]
    dFree = wallet_balances(pDb, [pW])[iId] - reserved_by_wallet(pDb, [iId])[iId] + pRelease
    if pAmount > dFree:
        raise TxnError(422, f"Only {_rp(max(dFree, dZERO))} in {pW['VWALLETNM']} is not kept for savings goals. "
                            "Take the rest from the goal first (Savings Goals → Withdraw → Spent).")


def sources(pDb, pUser: dict, pMain: dict, pTotal: Decimal, pParts, pAllowCredit: bool = True) -> list[tuple[dict, Decimal]]:
    """[(dompet, nominal)]: dompet utama + dompet tambahan. Semua dicek cukup saldonya."""
    aOut = []
    vSeen = {pMain["IWALLETID"]}
    dExtra = dZERO
    for vP in (pParts or [])[:nMAX_PARTS + 1]:
        iId = int(vP.get("walletId") or 0)
        vW = pDb["MYFFAFIN_MSTWALLETS"].find_one({"IWALLETID": iId})
        if not vW or vW["IUSERID"] != pUser["IUSERID"]:
            raise TxnError(403, "You can only use your own wallets")
        if vW["VSTATUS"] != "ACTIVE":
            raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
        if iId in vSeen:
            raise TxnError(422, f"{vW['VWALLETNM']} is used twice")
        if vW["VWALLETTYP"] == "CREDIT" and not pAllowCredit:
            raise TxnError(422, "Pay from cash or bank / e-wallet")
        assert_not_savings(vW)
        try:
            dAmt = parse_amount(vP.get("amount"), f"{vW['VWALLETNM']} amount")
        except MoneyError as vErr:
            raise TxnError(422, str(vErr)) from None
        if dAmt <= 0:
            raise TxnError(422, f"{vW['VWALLETNM']} amount must be greater than 0")
        vSeen.add(iId)
        dExtra += dAmt
        aOut.append((vW, dAmt))
    if len(aOut) > nMAX_PARTS:
        raise TxnError(422, f"Use at most {nMAX_PARTS + 1} wallets")
    dMain = pTotal - dExtra
    if dMain <= 0:
        raise TxnError(422, f"The other wallets already cover the total; remove {pMain['VWALLETNM']} or lower their amounts")
    for vW, dAmt in aOut:  # dompet tambahan dicek dulu (mis. dompet bersaldo 0 langsung ditolak)
        assert_enough(pDb, vW, dAmt)
    assert_enough(pDb, pMain, dMain)
    return [(pMain, dMain)] + aOut
