# =========================
# ARSIP: penyeimbang saldo & cek sebelum/sesudah
# - Data lama yang dihapus diganti baris pembawa saldo agar saldo dompet, goal, hutang cicilan
#   dan saldo patungan tetap sama persis setelah arsip.
# =========================
from core.money import dZERO, out, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc
from services.archive.archive_common import F, G, P, T, U, W, X
from services.budget.budget_service import expense_cap
from services.goal.goal_service import goal_balances
from services.installment.installment_common import debt_outstanding
from services.period import period_service as prd
from services.split.split_partner import split_balance
from services.wallet.wallet_service import (
    aWALLET_EXPENSE,
    reserved_by_wallet,
    wallet_balances,
)


# =========================
# PERHITUNGAN PENYEIMBANG
# =========================
def wallet_effect(vDocs: dict) -> dict:
    """Pengaruh dokumen yang dihapus pada saldo tiap dompet (aturan sama dengan Formula A)."""
    vE = {}

    def add(iW, d):
        if iW is not None:
            vE[iW] = vE.get(iW, dZERO) + d

    for v in vDocs[T]:
        if v.get("VSTATUS") != "ACTIVE":
            continue
        d = to_dec(v["MAMOUNT"])
        if v["VTRANSTYPE"] == "INCOME":
            add(v.get("IWALLETID"), d)
        elif v["VTRANSTYPE"] == "EXPENSE" and v.get("VSOURCE") in aWALLET_EXPENSE:
            add(v.get("IWALLETID"), -d)
        elif v["VTRANSTYPE"] == "ADVANCE":
            add(v.get("IWALLETID"), -d)
    for v in vDocs[F]:
        if v.get("VSTATUS") == "ACTIVE":
            d = to_dec(v["MAMOUNT"])
            add(v.get("ITOWLT"), d)
            add(v.get("IFROMWLT"), -d)
    for v in vDocs[P]:
        if v.get("VSTATUS") == "VALID":
            add(v.get("IWALLETID"), -to_dec(v["MPAYAMT"]))
    for v in vDocs[X]:
        if v.get("VSTATUS") != "ACTIVE":
            continue
        d, bHist = to_dec(v["MAMOUNT"]), v.get("BHISTORIC") == "Y"
        if v["VDIRECTION"] == "IN":
            if not bHist:
                add(v.get("IWALLETID"), -d)
                add(v.get("IHOLDWLT"), d)
        else:
            if v.get("VOUTMODE") == "MOVE":
                add(v.get("IHOLDWLT"), -d)
            if not bHist:
                add(v.get("IWALLETID"), d)
    return vE


def goal_openings(pDb, aDel: list[dict], sLast: str) -> list[dict]:
    """Catatan goal yang dihapus → 1 baris historis per (goal, user, dompet tabungan). Historis = tidak menggeser dompet."""
    vNet = {}
    for v in aDel:
        if v.get("VSTATUS") != "ACTIVE":
            continue
        k = (v["IGOALID"], v.get("IUSERID"), v.get("IHOLDWLT"))
        vNet[k] = vNet.get(k, dZERO) + to_dec(v["MAMOUNT"]) * (1 if v["VDIRECTION"] == "IN" else -1)
    vP = prd.period_by_code(pDb, sLast)
    dNow, aOut = now_utc(), []
    for (iG, iU, iHold), d in vNet.items():
        if d == 0:
            continue
        aOut.append({"IGLTRXID": next_seq(pDb, "SE_TXNGOALTRXS"), "IGOALID": iG, "IUSERID": iU,
                     "IWALLETID": None, "IHOLDWLT": iHold, "VOUTMODE": None if d > 0 else "KEEP", "ITRANSID": None,
                     "VDIRECTION": "IN" if d > 0 else "OUT", "MAMOUNT": to_d128(abs(d)), "DTRXDATE": vP["DEND"],
                     "VPERIODCD": sLast, "VNOTE": "Balance carried from archived periods", "BHISTORIC": "Y",
                     "VSTATUS": "ACTIVE", "VVOIDRSN": None, "DCREATED": dNow, "DUPDATED": dNow})
    return aOut


def split_carry(pDb, aDel: list[dict], sLast: str) -> list[dict]:
    """Talangan (ADVANCE) & pelunasan (SETTLE) lama → 1 talangan 'carried' tanpa dompet agar saldo antar pasangan sama."""
    aUsers = [u["IUSERID"] for u in pDb[U].find({}, {"IUSERID": 1}).sort("IUSERID", 1)]
    if len(aUsers) < 2:
        return []
    iA, iB = aUsers[0], aUsers[1]
    dE = dZERO  # dari sisi iA (positif = iB berhutang ke iA)
    for v in aDel:
        if v.get("VSTATUS") != "ACTIVE":
            continue
        bAdv = v.get("VTRANSTYPE") == "ADVANCE"
        bSettle = v.get("VTRFTYPE") == "SETTLE"
        if (bAdv or bSettle) and v.get("IUSERID") in (iA, iB):
            dE += to_dec(v["MAMOUNT"]) * (1 if v["IUSERID"] == iA else -1)
    if dE == 0:
        return []
    vP = prd.period_by_code(pDb, sLast)
    dNow = now_utc()
    return [{"ITRANSID": next_seq(pDb, "SE_TXNTRANS"), "DTRANSDT": vP["DEND"], "VPERIODCD": sLast,
             "IUSERID": iA if dE > 0 else iB, "IWALLETID": None, "ICATID": None, "VTRANSTYPE": "ADVANCE",
             "MAMOUNT": to_d128(abs(dE)), "VNOTE": "Split balance carried from archived periods", "VSOURCE": "ARCHIVE",
             "ISPLITID": None, "ISCHEDID": None, "ITRFID": None, "IRECITID": None, "VSTATUS": "ACTIVE",
             "VVOIDRSN": None, "ICREATEDBY": None, "DCREATED": dNow, "DUPDATED": dNow}]


# =========================
# CEK SEBELUM / SESUDAH
# =========================
def state(pDb) -> dict:
    aW = list(pDb[W].find({}))
    aU = [u["IUSERID"] for u in pDb[U].find({}, {"IUSERID": 1}).sort("IUSERID", 1)]
    aG = [g["IGOALID"] for g in pDb[G].find({}, {"IGOALID": 1})]
    vCap = {}
    for iU in aU:
        try:
            vCap[iU] = expense_cap(pDb, iU, prd.current_period(pDb)["VPERIODCD"])["Cap"]
        except Exception:
            vCap[iU] = None
    return {"Wallet": wallet_balances(pDb, aW), "Reserved": reserved_by_wallet(pDb, [w["IWALLETID"] for w in aW]),
            "Goal": goal_balances(pDb, aG), "Debt": {u: debt_outstanding(pDb, u) for u in aU},
            "Split": split_balance(pDb, aU[0], aU[1]) if len(aU) > 1 else dZERO, "Cap": vCap}


def compare(pDb, vB: dict, vA: dict) -> tuple[list[str], list[dict]]:
    aWarn, aRepair = [], []
    for iW, dB in vB["Wallet"].items():
        dDiff = dB - vA["Wallet"].get(iW, dZERO)
        if dDiff != 0:  # perbaiki: saldo yang tampil tidak boleh berubah karena arsip
            vW = pDb[W].find_one({"IWALLETID": iW})
            pDb[W].update_one({"IWALLETID": iW}, {"$set": {"MINITBAL": to_d128(to_dec(vW.get("MINITBAL")) + dDiff)}})
            aRepair.append({"Wallet": vW.get("VWALLETNM"), "Adjusted": out(dDiff)})
    for sKey, sName in (("Reserved", "goal money per wallet"), ("Goal", "goal balance"), ("Debt", "installment debt"),
                        ("Cap", "expense cap this period")):
        for k, d in vB[sKey].items():
            if d is not None and vA[sKey].get(k) != d:
                aWarn.append(f"{sName} changed for #{k}: {out(d)} → {out(vA[sKey].get(k))}")
    if vB["Split"] != vA["Split"]:
        aWarn.append(f"split balance changed: {out(vB['Split'])} → {out(vA['Split'])}")
    return aWarn, aRepair
