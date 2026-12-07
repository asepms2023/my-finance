# =========================
# ARSIP DATA LAMA (free up space) - satu database saja (MONGODB_DB), untuk berdua sekaligus
# Alur: preview → export ZIP (tiket tercatat) → run (password + kalimat konfirmasi + tiket yang sama)
#
# Yang DIHAPUS (periode sebelum "simpan N tahun terakhir"):
#   transaksi, transfer, pembayaran cicilan (yang tagihannya juga lama), catatan goal, item recurring,
#   cek saldo closing, split bill, plan (kecuali plan terakhir tiap user), kontrak cicilan yang selesai seluruhnya
# Yang DISIMPAN: user, setting, dompet, kategori, goal, template recurring, kontrak yang belum selesai + semua
#   jadwalnya, snapshot periode (grafik & rata-rata), daftar periode, audit log
# Agar angka hari ini TIDAK berubah:
#   - saldo awal dompet  += pengaruh dokumen yang dihapus (Formula A)   → saldo dompet sama
#   - catatan goal lama  → 1 baris "saldo awal" historis per goal/dompet → saldo goal & uang goal per dompet sama
#   - talangan/pelunasan lama → 1 baris ADVANCE "carried" tanpa dompet   → saldo antar pasangan sama
#   - go-live dipindah ke awal periode pertama yang disimpan
# Setelah selesai semua angka dicek ulang; selisih saldo dompet diperbaiki otomatis & dicatat di audit.
# =========================
import hashlib
import hmac
import io
import zipfile
from datetime import timedelta

from core.audit import write_audit
from core.money import dZERO, out, to_d128, to_dec
from core.security import verify_secret
from core.sequence import next_seq
from core.settings import get_settings
from core.timeutil import now_utc
from services.budget.budget_service import expense_cap
from services.budget.plan_metrics import go_live_code
from services.closing.closing_snapshot import has_snapshot
from services.export import export_data, export_xlsx
from services.goal.goal_service import goal_balances
from services.installment.installment_common import debt_outstanding
from services.period import period_service as prd
from services.settings import storage_service as stg
from services.split.split_partner import split_balance
from services.transaction.txn_common import TxnError
from services.wallet.wallet_service import aWALLET_EXPENSE, reserved_by_wallet, wallet_balances

T, F, P, X = "MYFFAFIN_TXNTRANS", "MYFFAFIN_TXNTRANSFRS", "MYFFAFIN_TXNPAYMENTS", "MYFFAFIN_TXNGOALTRXS"
S, I, SP = "MYFFAFIN_TXNSCHEDS", "MYFFAFIN_MSTINSTALLS", "MYFFAFIN_TXNSPLITS"
RI, RC, PL = "MYFFAFIN_TXNRECURS", "MYFFAFIN_TXNRECONS", "MYFFAFIN_TXNPLANS"
W, G, CFG, U = "MYFFAFIN_MSTWALLETS", "MYFFAFIN_MSTGOALS", "MYFFAFIN_MSTCONFIGS", "MYFFAFIN_MSTUSERS"
aKEEP_YEARS = (1, 2, 3)
nTICKET_HOURS = 24
vLABEL = {T: "Income & expense", F: "Transfers", P: "Installment payments", X: "Savings goal entries",
          S: "Installment bills", I: "Installment contracts", SP: "Split bills", RI: "Recurring items",
          RC: "Balance checks", PL: "Budgets / plans"}


# =========================
# PILIH DATA YANG DIARSIPKAN
# =========================
def _scope(pDb, nKeepMonths: int) -> dict:
    sCur = prd.current_period(pDb)["VPERIODCD"]
    sKeep = prd.add_months(sCur, -nKeepMonths)          # periode pertama yang DISIMPAN
    sLast = prd.add_months(sKeep, -1)                    # periode terakhir yang diarsipkan
    sGo = go_live_code(pDb)
    vOut = {"Current": sCur, "KeepFrom": sKeep, "LastArchived": sLast, "GoLive": sGo, "Periods": [], "Blocked": None}
    if not sGo:
        vOut["Blocked"] = "Set the go-live date first."
        return vOut
    if sLast < sGo:
        vP = prd.period_by_code(pDb, sGo)
        vOut["Blocked"] = (f"Nothing to archive yet: your data starts at {vP['VLABEL'] if vP else sGo}, "
                           "which is inside the period you keep.")
        return vOut
    aCodes, s = [], sGo
    while s <= sLast:
        aCodes.append(s)
        s = prd.add_months(s, 1)
    vOut["Periods"] = aCodes
    aBad = []
    for s in aCodes:
        vP = prd.period_by_code(pDb, s)
        if not vP or vP["VSTATUS"] != "LOCKED" or not has_snapshot(pDb, s):
            aBad.append(s)
    if aBad:
        vOut["Blocked"] = ("These periods are not closed and locked yet: " + ", ".join(aBad)
                           + ". Close them in Period Closing first.")
    return vOut


def _select(pDb, sLast: str) -> dict:
    """Daftar _id per koleksi yang akan dihapus (semua status)."""
    vLe = {"VPERIODCD": {"$lte": sLast}}
    vSel = {}
    # kontrak cicilan yang SELURUH jadwal & pembayarannya ada di periode arsip dan sudah selesai
    aDropContracts = []
    for c in pDb[I].find({"VSTATUS": {"$in": ["CLOSED", "CANCELLED"]}}, {"IINSTLID": 1}):
        iId = c["IINSTLID"]
        if pDb[S].find_one({"IINSTLID": iId, "VPERIODCD": {"$gt": sLast}}, {"_id": 1}):
            continue
        aSch = [s["ISCHEDID"] for s in pDb[S].find({"IINSTLID": iId}, {"ISCHEDID": 1})]
        if pDb[P].find_one({"ISCHEDID": {"$in": aSch}, "VPERIODCD": {"$gt": sLast}}, {"_id": 1}):
            continue
        aDropContracts.append(iId)
    vSel[I] = [c["_id"] for c in pDb[I].find({"IINSTLID": {"$in": aDropContracts}}, {"_id": 1})]
    vSel[S] = [s["_id"] for s in pDb[S].find({"IINSTLID": {"$in": aDropContracts}}, {"_id": 1})]
    # pembayaran lama: hanya bila tagihannya juga di periode arsip (pembayaran sangat awal untuk tagihan baru disimpan)
    vOldSched = {s["ISCHEDID"] for s in pDb[S].find({"VPERIODCD": {"$lte": sLast}}, {"ISCHEDID": 1})}
    vSel[P] = [p["_id"] for p in pDb[P].find(vLe, {"ISCHEDID": 1}) if p.get("ISCHEDID") in vOldSched]
    for sCol in (T, F, X, RI, RC, SP):
        vSel[sCol] = [d["_id"] for d in pDb[sCol].find(vLe, {"_id": 1})]
    # plan: simpan plan terakhir tiap user (Expected income bergulir dari plan tersimpan terakhir)
    vLatest = {}
    for d in pDb[PL].find(vLe, {"IUSERID": 1, "VPERIODCD": 1}):
        if d["IUSERID"] not in vLatest or d["VPERIODCD"] > vLatest[d["IUSERID"]]["VPERIODCD"]:
            vLatest[d["IUSERID"]] = d
    vKeepPlan = {d["_id"] for d in vLatest.values()}
    vSel[PL] = [d["_id"] for d in pDb[PL].find(vLe, {"_id": 1}) if d["_id"] not in vKeepPlan]
    return vSel


def _fingerprint(pDb, vSel: dict) -> str:
    """Sidik data yang akan dihapus: berubah bila ada data lama yang berubah setelah ZIP dibuat."""
    h = hashlib.sha256()
    for sCol in sorted(vSel):
        h.update(f"{sCol}:{len(vSel[sCol])}:".encode())
        for v in pDb[sCol].find({"_id": {"$in": vSel[sCol]}}, {"MAMOUNT": 1, "MPAYAMT": 1, "VSTATUS": 1}).sort("_id", 1):
            h.update(f"{v['_id']}|{v.get('MAMOUNT') or v.get('MPAYAMT')}|{v.get('VSTATUS')}".encode())
    return h.hexdigest()


# =========================
# PREVIEW & EXPORT
# =========================
def preview(pDb, nKeepYears: int) -> dict:
    nKeep = _keep_months(nKeepYears)
    vSc = _scope(pDb, nKeep)
    vOut = {"Database": pDb.name, "IsProduction": get_settings().APP_ENV == "production", "KeepYears": nKeepYears,
            **{k: vSc[k] for k in ("Current", "KeepFrom", "LastArchived", "GoLive", "Blocked")},
            "Periods": [_label(pDb, s) for s in vSc["Periods"]], "Counts": [], "ApproxBytes": 0,
            "Range": _range(pDb, vSc["Periods"][0], vSc["LastArchived"]) if vSc["Periods"] else None,
            "Phrase": f"ARCHIVE {pDb.name} {vSc['LastArchived'][:4]}", "Ticket": None}
    if vSc["Blocked"]:
        return vOut
    vSel = _select(pDb, vSc["LastArchived"])
    # perkiraan dari ukuran DATA saja: index tidak langsung mengecil di Atlas setelah data dihapus
    vAvg = {x["Col"]: (x["DataBytes"] // x["Docs"]) if x["Docs"] else 300 for x in stg._coll_sizes(pDb)}
    for sCol, aIds in vSel.items():
        if aIds:
            vOut["Counts"].append({"Name": vLABEL[sCol], "Count": len(aIds)})
            vOut["ApproxBytes"] += len(aIds) * vAvg.get(sCol, 300)
    vT = (_cfg(pDb).get("VARCHTICKET") or {})
    if vT.get("KeepFrom") == vSc["KeepFrom"] and _ticket_fresh(vT):
        vOut["Ticket"] = {"At": vT["At"], "By": vT.get("ByName")}
    return vOut


def export_zip(pDb, pUser: dict, nKeepYears: int) -> tuple[bytes, str]:
    vSc = _scope(pDb, _keep_months(nKeepYears))
    if vSc["Blocked"]:
        raise TxnError(409, vSc["Blocked"])
    vSel = _select(pDb, vSc["LastArchived"])
    oBuf = io.BytesIO()
    aLines = [f"myfinaa archive · database {pDb.name}",
              f"Periods: {_range(pDb, vSc['Periods'][0], vSc['LastArchived'])} ({len(vSc['Periods'])} period(s))",
              f"Exported {now_utc().isoformat(timespec='minutes')} UTC by {_name(pUser)}", "",
              "One Excel file per period: summary, transactions, transfers, installments, savings goals, plan vs actual.",
              "This is a copy to read. It cannot be imported back into myfinaa.", ""]
    with zipfile.ZipFile(oBuf, "w", zipfile.ZIP_DEFLATED) as z:
        for s in vSc["Periods"]:
            vRep = export_data.collect(pDb, s)
            z.writestr(export_xlsx.file_name(vRep), export_xlsx.build(vRep))
            aLines.append(f"- {export_xlsx.file_name(vRep)}")
        z.writestr("README.txt", "\n".join(aLines) + "\n")
    # tiket: hanya data yang SAMA dengan isi ZIP ini yang boleh dihapus (berlaku 24 jam)
    pDb[CFG].update_one({"IUSERID": 0}, {"$set": {"VARCHTICKET": {
        "KeepFrom": vSc["KeepFrom"], "Fp": _sign(pDb, vSc["KeepFrom"], _fingerprint(pDb, vSel)),
        "At": now_utc().isoformat(timespec="seconds"), "By": pUser["IUSERID"], "ByName": _name(pUser)}}})
    write_audit(pDb, pUser["IUSERID"], "ARCHIVE_EXPORTED", "ARCHIVE", None,
                {"KeepFrom": vSc["KeepFrom"], "Periods": len(vSc["Periods"])})
    sName = f"myfinaa_archive_{pDb.name}_{vSc['Periods'][0]}_to_{vSc['LastArchived']}.zip"
    return oBuf.getvalue(), sName


# =========================
# JALANKAN ARSIP
# =========================
def run(pDb, pUser: dict, nKeepYears: int, sPassword: str, sPhrase: str, bSaved: bool, fnTxn) -> dict:
    vSc = _scope(pDb, _keep_months(nKeepYears))
    if vSc["Blocked"]:
        raise TxnError(409, vSc["Blocked"])
    if not bSaved:
        raise TxnError(422, "Tick 'I have saved the ZIP' first")
    if not verify_secret(sPassword or "", pUser.get("VPASSHASH")):
        raise TxnError(403, "Password is incorrect")
    sPhraseOk = f"ARCHIVE {pDb.name} {vSc['LastArchived'][:4]}"
    if (sPhrase or "").strip() != sPhraseOk:
        raise TxnError(422, f"Type exactly: {sPhraseOk}")
    sLast = vSc["LastArchived"]
    vSel = _select(pDb, sLast)
    vT = _cfg(pDb).get("VARCHTICKET") or {}
    if (vT.get("KeepFrom") != vSc["KeepFrom"] or not _ticket_fresh(vT)
            or not hmac.compare_digest(vT.get("Fp", ""), _sign(pDb, vSc["KeepFrom"], _fingerprint(pDb, vSel)))):
        raise TxnError(409, "Download the ZIP for this range again first (the old data changed or the ZIP is older "
                            "than 24 hours).")

    vBefore = _state(pDb)
    vDocs = {sCol: list(pDb[sCol].find({"_id": {"$in": aIds}})) for sCol, aIds in vSel.items()}
    vWalletAdd = _wallet_effect(vDocs)
    aGoalOpen = _goal_openings(pDb, vDocs[X], sLast)
    aCarry = _split_carry(pDb, vDocs[T] + vDocs[F], sLast)
    vKeepStart = prd.period_by_code(pDb, vSc["KeepFrom"])["DSTART"]
    dNow = now_utc()

    def work(pSession):
        for sCol, aIds in vSel.items():
            if aIds:
                pDb[sCol].delete_many({"_id": {"$in": aIds}}, session=pSession)
        for iW, dAdd in vWalletAdd.items():
            if dAdd != 0:
                vW = pDb[W].find_one({"IWALLETID": iW}, session=pSession)
                if vW:
                    pDb[W].update_one({"IWALLETID": iW}, {"$set": {
                        "MINITBAL": to_d128(to_dec(vW.get("MINITBAL")) + dAdd), "DUPDATED": dNow}}, session=pSession)
        pDb[W].update_many({"DOPENDATE": {"$lt": vKeepStart}}, {"$set": {"DOPENDATE": vKeepStart}}, session=pSession)
        if aGoalOpen:
            pDb[X].insert_many(aGoalOpen, session=pSession)
        if aCarry:
            pDb[T].insert_many(aCarry, session=pSession)
        pDb[CFG].update_one({"IUSERID": 0}, {"$set": {"DGOLIVE": vKeepStart, "DUPDATED": dNow},
                                             "$unset": {"VARCHTICKET": ""}}, session=pSession)

    fnTxn(work)
    vAfter = _state(pDb)
    aWarn, aRepair = _compare(pDb, vBefore, vAfter)
    nRemoved = sum(len(v) for v in vSel.values())
    vStorage = stg._cluster(pDb)
    sRange = _range(pDb, vSc["Periods"][0], sLast)
    write_audit(pDb, pUser["IUSERID"], "ARCHIVE_DONE", "ARCHIVE", None, {
        "Database": pDb.name, "Range": sRange, "KeepFrom": vSc["KeepFrom"],
        "Removed": {vLABEL[k]: len(v) for k, v in vSel.items() if v}, "Repairs": aRepair, "Warnings": aWarn})
    aMailed = _mail_done(pDb, pUser, sRange, nRemoved, vStorage, aWarn)
    return {"Range": sRange, "Removed": nRemoved, "UsedBytes": vStorage["Total"],
            "Pct": round(vStorage["Total"] * 100 / stg.nLIMIT_BYTES, 2), "Warnings": aWarn, "Repairs": aRepair,
            "Emailed": aMailed, "NewGoLive": vSc["KeepFrom"]}


# =========================
# PERHITUNGAN PENYEIMBANG
# =========================
def _wallet_effect(vDocs: dict) -> dict:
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


def _goal_openings(pDb, aDel: list[dict], sLast: str) -> list[dict]:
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


def _split_carry(pDb, aDel: list[dict], sLast: str) -> list[dict]:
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
def _state(pDb) -> dict:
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


def _compare(pDb, vB: dict, vA: dict) -> tuple[list[str], list[dict]]:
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


# =========================
# BANTUAN
# =========================
def _keep_months(nYears) -> int:
    try:
        n = int(nYears)
    except (TypeError, ValueError):
        n = 0
    if n not in aKEEP_YEARS:
        raise TxnError(422, "Choose to keep 1, 2 or 3 years")
    return n * 12


def _cfg(pDb) -> dict:
    return pDb[CFG].find_one({"IUSERID": 0}) or {}


def _sign(pDb, sKeep: str, sFp: str) -> str:
    sKey = get_settings().JWT_SECRET_KEY.encode()
    return hmac.new(sKey, f"{pDb.name}|{sKeep}|{sFp}".encode(), hashlib.sha256).hexdigest()


def _ticket_fresh(vT: dict) -> bool:
    from datetime import datetime
    try:
        dAt = datetime.fromisoformat(vT["At"])
    except (KeyError, ValueError):
        return False
    return now_utc() - dAt <= timedelta(hours=nTICKET_HOURS)


def _label(pDb, sCode: str) -> str:
    vP = prd.period_by_code(pDb, sCode)
    return vP["VLABEL"] if vP else sCode


def _range(pDb, sFirst: str, sLast: str) -> str:
    """Contoh: 24 Nov 2026 – 23 Jan 2027 (awal periode pertama s.d. akhir periode terakhir)."""
    from core.timeutil import wib_date
    vA, vB = prd.period_by_code(pDb, sFirst), prd.period_by_code(pDb, sLast)
    return f"{wib_date(vA['DSTART']).strftime('%d %b %Y')} – {wib_date(vB['DEND']).strftime('%d %b %Y')}"


def _name(pUser: dict) -> str:
    return pUser.get("VDISPNAME") or pUser["VUSERNAME"]


def _mail_done(pDb, pUser: dict, sRange: str, nRemoved: int, vStorage: dict, aWarn: list[str]) -> list[str]:
    from html import escape
    sEnv = "production" if get_settings().APP_ENV == "production" else "development"
    nPct = vStorage["Total"] * 100 / stg.nLIMIT_BYTES
    sUse = f"{vStorage['Total'] / 1048576:.1f} MB of 512 MB ({nPct:.1f}%)"
    sSubject = f"myfinaa · old data archived ({pDb.name})"
    aText = [f"{_name(pUser)} archived old data on {pDb.name} ({sEnv}).", f"Periods: {sRange}",
             f"Records removed: {nRemoved:,}".replace(",", "."), f"Storage now: {sUse}", "",
             "Balances, goals, installments and reports for the periods you kept are unchanged.",
             "The archived periods are only in the ZIP that was downloaded."]
    if aWarn:
        aText += ["", "Please check:"] + [f"- {w}" for w in aWarn]
    sHtml = "".join(f"<p>{escape(x)}</p>" if x else "" for x in aText)
    return stg._mail_all(pDb, sSubject, "\n".join(aText), sHtml)

