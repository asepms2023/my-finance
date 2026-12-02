# =========================
# PERIOD CLOSING - cocokkan saldo (KPI-02)
# Pengguna mengisi saldo ASLI tiap dompetnya (lihat di aplikasi bank / e-wallet / dompet fisik) SAAT INI,
# lalu dibandingkan dengan saldo di aplikasi saat ini. Selisih dihitung ulang setiap kali halaman dibuka,
# jadi setelah transaksi yang terlupa dicatat, selisihnya langsung berubah tanpa mengisi ulang.
# Selisih tidak memblokir Close (BRD: peringatan saja).
# Catatan: dibandingkan dengan saldo SEKARANG (bukan per akhir periode) karena itu yang terlihat di aplikasi
# bank; selisih bisa berasal dari periode mana pun yang masih terbuka.
# =========================
from core.audit import write_audit
from core.money import MoneyError, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc
from services.period import period_service as prd
from services.budget.plan_metrics import go_live_code
from services.transaction.txn_common import TxnError
from services.wallet.wallet_service import wallet_balances

sCOL_R = "MYFFAFIN_TXNRECONS"


def recon_rows(pDb, pUser: dict, pCode: str, pUsers: list[dict]) -> dict:
    vNames = {u["IUSERID"]: u.get("VDISPNAME") or u["VUSERNAME"] for u in pUsers}
    aW = list(pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": {"$in": list(vNames)}, "VSTATUS": "ACTIVE"})
              .sort([("IUSERID", 1), ("VWALLETTYP", 1), ("VWALLETNM", 1)]))
    vBal = wallet_balances(pDb, aW)
    vRec = {r["IWALLETID"]: r for r in pDb[sCOL_R].find({"VPERIODCD": pCode})}
    aRows = []
    for w in aW:
        r = vRec.get(w["IWALLETID"])
        dApp = vBal[w["IWALLETID"]]
        dReal = to_dec(r["MREALBAL"]) if r else None
        aRows.append({
            "WalletId": w["IWALLETID"], "Wallet": w["VWALLETNM"], "Type": w["VWALLETTYP"],
            "Owner": vNames.get(w["IUSERID"]), "Mine": w["IUSERID"] == pUser["IUSERID"],
            "App": out(dApp), "Real": out(dReal) if r else None, "Diff": out(dReal - dApp) if r else None,
            "Status": "NOT_CHECKED" if not r else ("MATCH" if dReal == dApp else "DIFF"),
            "Checked": r["DRECON"].isoformat() if r else None,
        })
    return {"Rows": aRows, "Checked": sum(1 for x in aRows if x["Status"] != "NOT_CHECKED"),
            "Mismatch": sum(1 for x in aRows if x["Status"] == "DIFF"), "Total": len(aRows)}


def save_recon(pDb, pUser: dict, pCode: str, pItems: list[dict]) -> dict:
    vP = pDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": pCode})
    sGo = go_live_code(pDb)
    if not vP or not sGo or pCode < sGo:
        raise TxnError(404, "Period not found")
    if vP["VSTATUS"] != "OPEN" or pCode < prd.oldest_open_code(pDb):
        raise TxnError(409, "Period is closed")
    if not pItems:
        raise TxnError(422, "Enter at least one balance")
    vMine = {w["IWALLETID"]: w for w in pDb["MYFFAFIN_MSTWALLETS"].find(
        {"IUSERID": pUser["IUSERID"], "VSTATUS": "ACTIVE"})}
    aClean = []
    for vIt in pItems:
        iId = int(vIt.get("walletId") or 0)
        vW = vMine.get(iId)
        if not vW:
            raise TxnError(403, "You can only check your own wallets")
        if vIt.get("real") in (None, ""):
            continue
        try:
            dReal = parse_amount(vIt["real"], f"{vW['VWALLETNM']} balance", vW["VWALLETTYP"] == "CREDIT")
        except MoneyError as vErr:
            raise TxnError(422, str(vErr)) from None
        aClean.append((vW, dReal))
    if not aClean:
        raise TxnError(422, "Enter at least one balance")
    vBal = wallet_balances(pDb, [w for w, _ in aClean])
    dNow = now_utc()
    vAudit = {}
    for vW, dReal in aClean:
        iId = vW["IWALLETID"]
        vSet = {"MREALBAL": to_d128(dReal), "MAPPBAL": to_d128(vBal[iId]), "IUSERID": pUser["IUSERID"], "DRECON": dNow}
        vRes = pDb[sCOL_R].update_one({"VPERIODCD": pCode, "IWALLETID": iId}, {"$set": vSet})
        if not vRes.matched_count:
            pDb[sCOL_R].insert_one(dict(vSet, IRECONID=next_seq(pDb, "SE_TXNRECONS"), VPERIODCD=pCode, IWALLETID=iId))
        vAudit[vW["VWALLETNM"]] = {"Real": str(dReal), "App": str(vBal[iId])}
    write_audit(pDb, pUser["IUSERID"], "BALANCE_CHECKED", "PERIOD", None, {"Period": pCode, "Wallets": vAudit})
    return {"Saved": len(aClean)}
