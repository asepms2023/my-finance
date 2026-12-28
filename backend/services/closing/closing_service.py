# =========================
# PERIOD CLOSING (BRD 6.7, PROCMYFFAFINCLOSEPRD / PROCMYFFAFINREOPENPRD, MYFFAFIN009)
# - Siapa: Asep atau Anti, tanpa persetujuan pihak lain; satu periode berlaku untuk berdua
# - Close: tanggal akhir periode sudah lewat (WIB), periode sebelumnya sudah CLOSED/LOCKED (berurutan),
#          periode sejak go-live & masih di dalam jendela koreksi
# - Checklist (tidak memblokir): recurring & split yang belum dikonfirmasi (ikut di-SKIP otomatis),
#   tagihan cicilan belum Confirm / belum lunas, cocokkan saldo dompet (closing_recon.py)
# - Saat Close: snapshot Asep, Anti, Couple (closing_snapshot.py), item menggantung di-SKIP, status CLOSED
# - Reopen: alasan wajib; semua periode CLOSED setelahnya ikut dibuka; snapshot dihapus; item yang
#           di-SKIP otomatis saat Close dikembalikan ke PENDING
# - Periode yang keluar jendela tanpa pernah di-Close: snapshot dibuat otomatis (auto_close_old)
# =========================
from core.audit import write_audit
from core.money import out, to_dec
from core.reqcache import clear as reqcache_clear
from core.timeutil import now_utc, test_today, today_wib, wib_date
from services.closing import closing_snapshot as snap
from services.period import period_service as prd
from services.installment.installment_common import conf_amount, outstanding
from services.budget.plan_metrics import go_live_code
from services.recurring.recurring_item import describe
from services.transaction.txn_common import TxnError

sCOL_RI = "MYFFAFIN_TXNRECURS"
sCOL_SP = "MYFFAFIN_TXNSPLITS"
sAUTO_NOTE = "Skipped automatically at Period Closing"


def _users(pDb) -> list[dict]:
    return list(pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}).sort("IUSERID", 1))


def _name(pUser: dict | None) -> str | None:
    return (pUser.get("VDISPNAME") or pUser["VUSERNAME"]) if pUser else None


def _period(pDb, pCode: str) -> dict:
    vP = pDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": pCode})
    if not vP:
        raise TxnError(404, f"Period {pCode} not found")
    return vP


# =========================
# ATURAN CLOSE / REOPEN
# =========================
def close_block(pDb, pP: dict, pGoLive: str | None, pOldest: str) -> str | None:
    """Alasan periode belum bisa di-Close (None = boleh)."""
    sCode = pP["VPERIODCD"]
    if pP["VSTATUS"] != "OPEN":
        return "Already closed" if pP["VSTATUS"] == "CLOSED" else "Locked"
    if not pGoLive or sCode < pGoLive:
        return "Before the start date (history only)"
    if sCode < pOldest:
        return "Locked"
    if wib_date(pP["DEND"]) >= today_wib():
        return f"Can be closed after {wib_date(pP['DEND']).strftime('%d %b %Y')}"
    vPrev = pDb[prd.sCOL_PERIODS].find_one({"DEND": {"$lt": pP["DSTART"]}}, sort=[("DEND", -1)])
    if vPrev and vPrev["VPERIODCD"] >= pGoLive and vPrev["VSTATUS"] == "OPEN" and vPrev["VPERIODCD"] >= pOldest:
        return f"Close {vPrev['VLABEL']} first"
    return None


def reopen_chain(pDb, pCode: str) -> list[dict]:
    """Periode CLOSED yang ikut dibuka: pCode dan semua CLOSED sesudahnya (bertingkat)."""
    return list(pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$gte": pCode}, "VSTATUS": "CLOSED"}).sort("VPERIODCD", 1))


def reopen_block(pDb, pP: dict, pOldest: str) -> str | None:
    if pP["VSTATUS"] == "LOCKED" or pP["VPERIODCD"] < pOldest:
        return "Locked (older than 3 periods)"
    if pP["VSTATUS"] != "CLOSED":
        return "Not closed"
    return None


# =========================
# CHECKLIST
# =========================
def checklist(pDb, pCode: str, pUsers: list[dict]) -> dict:
    vNames = {u["IUSERID"]: _name(u) for u in pUsers}
    vTpl = {r["IRECURID"]: r for r in pDb["MYFFAFIN_MSTRECURS"].find()}
    vWallets = {w["IWALLETID"]: w for w in pDb["MYFFAFIN_MSTWALLETS"].find()}
    vCats = {c["ICATID"]: c for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    aRecur = []
    for v in pDb[sCOL_RI].find({"VPERIODCD": pCode, "VSTATUS": "PENDING"}).sort("DDUEDATE", 1):
        vR = vTpl.get(v["IRECURID"])
        aRecur.append({"Owner": vNames.get(v["IUSERID"]), "Name": describe(pDb, vR, vWallets, vCats) if vR else "-",
                       "Due": wib_date(v["DDUEDATE"]).isoformat(), "Amount": out(v["MPLANAMT"])})
    aSplit = [{"Owner": vNames.get(v["IPARTNERID"]), "From": vNames.get(v["ICREATORID"]),
               "Date": wib_date(v["DSPLITDT"]).isoformat(), "Amount": out(v["MPRTSHARE"]),
               "Category": vCats.get(v["ICATID"], {}).get("VCATNM")}
              for v in pDb[sCOL_SP].find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE", "VPAYMODE": "EACH",
                                          "VPRTSTAT": "PENDING"}).sort("DSPLITDT", 1)]
    aS = list(pDb["MYFFAFIN_TXNSCHEDS"].find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE", "BHISTORIC": {"$ne": "Y"},
                                              "VPAYSTAT": {"$ne": "PAID"}}).sort("DDUEDATE", 1))
    vC = {c["IINSTLID"]: c for c in pDb["MYFFAFIN_MSTINSTALLS"].find(
        {"IINSTLID": {"$in": [s["IINSTLID"] for s in aS]}})}
    aBills = [{"Owner": vNames.get(s["IUSERID"]), "Provider": vC.get(s["IINSTLID"], {}).get("VPROVIDER"),
               "Seq": s["ISEQNO"], "Tenor": vC.get(s["IINSTLID"], {}).get("ITENOR"),
               "Due": wib_date(s["DDUEDATE"]).isoformat(), "Left": out(outstanding(s)),
               "NeedConfirm": s.get("VMODE") == "ADJUSTMENT" and s.get("VCONFSTAT") != "CONFIRMED"} for s in aS]
    return {"Recurring": aRecur, "Splits": aSplit, "Bills": aBills,
            "Doubles": _doubles(pDb, pCode, vNames, vTpl, vWallets, vCats)}


def _doubles(pDb, pCode: str, vNames: dict, vTpl: dict, vWallets: dict, vCats: dict) -> list[dict]:
    """Pengingat (bukan penghalang): transaksi berulang pengeluaran yang sudah dikonfirmasi di periode ini dan
    tagihan cicilan dengan nominal hampir sama (<= 5%), pemilik sama, jatuh tempo berdekatan (<= 3 hari)."""
    from decimal import Decimal  # noqa: PLC0415
    aR = [v for v in pDb[sCOL_RI].find({"VPERIODCD": pCode, "VSTATUS": "CONFIRMED"})
          if (vTpl.get(v["IRECURID"]) or {}).get("VTRANSTYPE") == "EXPENSE"]
    if not aR:
        return []
    aS = list(pDb["MYFFAFIN_TXNSCHEDS"].find({"VPERIODCD": pCode, "VSTATUS": "ACTIVE", "BHISTORIC": {"$ne": "Y"}}))
    vC = {c["IINSTLID"]: c for c in pDb["MYFFAFIN_MSTINSTALLS"].find({"IINSTLID": {"$in": [x["IINSTLID"] for x in aS]}})}
    aOut = []
    for r in aR:
        dA = to_dec(r.get("MACTUALAMT") or r["MPLANAMT"])
        dD = wib_date(r["DDUEDATE"])
        for x in aS:
            dB = conf_amount(x)
            if x["IUSERID"] != r["IUSERID"] or dA <= 0 or dB <= 0 or abs(dA - dB) > max(dA, dB) * Decimal("0.05"):
                continue
            if abs((wib_date(x["DDUEDATE"]) - dD).days) > 3:
                continue
            aOut.append({"Owner": vNames.get(r["IUSERID"]), "Recurring": describe(pDb, vTpl[r["IRECURID"]], vWallets, vCats),
                         "RecurAmount": out(dA), "Provider": vC.get(x["IINSTLID"], {}).get("VPROVIDER"),
                         "BillAmount": out(dB)})
            break
    return aOut


# =========================
# AUTO SKIP & KEMBALIKAN
# =========================
def _auto_skip(pDb, pCode: str, pSession=None) -> dict:
    dNow = now_utc()
    nR = pDb[sCOL_RI].update_many({"VPERIODCD": pCode, "VSTATUS": "PENDING"}, {"$set": {
        "VSTATUS": "SKIPPED", "VNOTE": sAUTO_NOTE, "BAUTOSKIP": "Y", "DUPDATED": dNow}},
        session=pSession).modified_count
    nS = pDb[sCOL_SP].update_many({"VPERIODCD": pCode, "VSTATUS": "ACTIVE", "VPAYMODE": "EACH", "VPRTSTAT": "PENDING"},
                                  {"$set": {"VPRTSTAT": "SKIPPED", "BAUTOSKIP": "Y", "DUPDATED": dNow}},
                                  session=pSession).modified_count
    return {"Recurring": nR, "Splits": nS}


def _undo_auto_skip(pDb, pCodes: list[str], pSession=None) -> None:
    dNow = now_utc()
    pDb[sCOL_RI].update_many({"VPERIODCD": {"$in": pCodes}, "VSTATUS": "SKIPPED", "BAUTOSKIP": "Y",
                              "VNOTE": sAUTO_NOTE}, {
        "$set": {"VSTATUS": "PENDING", "VNOTE": None, "DUPDATED": dNow}, "$unset": {"BAUTOSKIP": ""}}, session=pSession)
    pDb[sCOL_SP].update_many({"VPERIODCD": {"$in": pCodes}, "VPRTSTAT": "SKIPPED", "BAUTOSKIP": "Y"}, {
        "$set": {"VPRTSTAT": "PENDING", "DUPDATED": dNow}, "$unset": {"BAUTOSKIP": ""}}, session=pSession)


# =========================
# CLOSE / REOPEN
# =========================
def close(pDb, pUser: dict | None, pCode: str, pTxn, pAuto: bool = False) -> dict:
    """pUser None + pAuto True = ditutup otomatis oleh job harian (closing_auto.py)."""
    iActor = pUser["IUSERID"] if pUser else None
    vP = _period(pDb, pCode)
    sWhy = close_block(pDb, vP, go_live_code(pDb), prd.oldest_open_code(pDb))
    if sWhy:
        raise TxnError(409, sWhy)
    aDocs = snap.build(pDb, vP, [u["IUSERID"] for u in _users(pDb)])
    vSkipped = {}

    def work(pSession):
        snap.save(pDb, aDocs, pSession)
        vSkipped.update(_auto_skip(pDb, pCode, pSession))
        pDb[prd.sCOL_PERIODS].update_one({"VPERIODCD": pCode}, {"$set": {
            "VSTATUS": "CLOSED", "ICLOSEDBY": iActor, "DCLOSED": now_utc(),
            "BAUTOCLOSE": "Y" if pAuto else "N", "BAUTOACK": "N"}}, session=pSession)

    pTxn(work)
    write_audit(pDb, iActor, "PERIOD_AUTOCLOSED" if pAuto else "PERIOD_CLOSED", "PERIOD", None,
                {"Period": pCode, "Skipped": vSkipped})
    return {"Period": pCode, "Skipped": vSkipped}


def reopen(pDb, pUser: dict, pCode: str, pReason: str, pTxn) -> dict:
    sReason = " ".join(str(pReason or "").split())
    if len(sReason) < 3:
        raise TxnError(422, "Reason is required")
    if len(sReason) > 200:
        raise TxnError(422, "Reason is too long (max 200 characters)")
    vP = _period(pDb, pCode)
    sWhy = reopen_block(pDb, vP, prd.oldest_open_code(pDb))
    if sWhy:
        raise TxnError(409, sWhy)
    aCodes = [v["VPERIODCD"] for v in reopen_chain(pDb, pCode)]

    def work(pSession):
        pDb[snap.sCOL_SNAPS].delete_many({"VPERIODCD": {"$in": aCodes}, "BHISTORIC": {"$ne": "Y"}}, session=pSession)
        _undo_auto_skip(pDb, aCodes, pSession)
        pDb[prd.sCOL_PERIODS].update_many({"VPERIODCD": {"$in": aCodes}}, {"$set": {
            "VSTATUS": "OPEN", "VREOPENRSN": sReason, "IREOPENBY": pUser["IUSERID"], "DREOPENED": now_utc(),
            "BAUTOCLOSE": "N"}},
            session=pSession)

    pTxn(work)
    write_audit(pDb, pUser["IUSERID"], "PERIOD_REOPENED", "PERIOD", None, {"Periods": aCodes, "Reason": sReason})
    return {"Reopened": aCodes}


def auto_close_old(pDb) -> list[str]:
    """Periode sejak go-live yang sudah keluar jendela tanpa snapshot: snapshot + auto-skip, lalu LOCKED."""
    sGo = go_live_code(pDb)
    if not sGo:
        return []
    sOldest = prd.oldest_open_code(pDb)
    aIds = [u["IUSERID"] for u in _users(pDb)]
    aDone = []
    for vP in pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$gte": sGo, "$lt": sOldest}}).sort("VPERIODCD", 1):
        if snap.has_snapshot(pDb, vP["VPERIODCD"]):
            continue
        snap.save(pDb, snap.build(pDb, vP, aIds))
        _auto_skip(pDb, vP["VPERIODCD"])
        if not vP.get("DCLOSED"):
            pDb[prd.sCOL_PERIODS].update_one({"VPERIODCD": vP["VPERIODCD"]}, {"$set": {"DCLOSED": now_utc()}})
        aDone.append(vP["VPERIODCD"])
    if aDone:
        write_audit(pDb, None, "PERIOD_AUTOCLOSED", "PERIOD", None, {"Periods": aDone})
        reqcache_clear()  # snapshot baru: jangan pakai hasil baca lama di request yang sama
    prd.lock_old_periods(pDb)
    return aDone


# =========================
# TAMPILAN
# =========================
def _snap_row(pDoc: dict | None) -> dict | None:
    if not pDoc:
        return None
    vRow = {k: out(to_dec(pDoc.get(f))) for k, f in (
        ("Cash", "MCASH"), ("Cashless", "MCASHLESS"), ("Goals", "MGOALBAL"), ("Total", "MTOTAL"),
        ("Debt", "MDEBTOUT"), ("Net", "MNET"), ("Income", "MINCOME"), ("PartnerNet", "MPARTNERNET"),
        ("Routine", "MROUTEXP"), ("DebtExpense", "MDEBTEXP"), ("Saved", "MSAVEACT"), ("SaveTarget", "MSAVETGT"),
        ("Cap", "MEXPCAP"), ("UsedPlanned", "MSAVEUSED"))}
    # snapshot lama (sebelum ada MSAVEIN): pakai angka bersih
    vRow["Deposited"] = out(to_dec(pDoc["MSAVEIN"] if pDoc.get("MSAVEIN") is not None else pDoc.get("MSAVEACT")))
    return vRow


def view(pDb, pUser: dict, pCode: str | None) -> dict:
    from services.closing.closing_auto import auto_close_on, grace_days  # hindari import melingkar
    from services.closing.closing_recon import recon_rows
    auto_close_old(pDb)
    sGo = go_live_code(pDb)
    if not sGo:
        return {"GoLive": None}
    vCur = prd.current_period(pDb)
    sOldest = prd.oldest_open_code(pDb)
    aUsers = _users(pDb)
    vNames = {u["IUSERID"]: _name(u) for u in aUsers}
    nGrace = grace_days(pDb)
    aP = list(pDb[prd.sCOL_PERIODS].find({"VPERIODCD": {"$gte": sGo, "$lte": vCur["VPERIODCD"]}}).sort("VPERIODCD", -1))
    aRows = []
    for v in aP:
        sStatus = "LOCKED" if v["VPERIODCD"] < sOldest else v["VSTATUS"]
        aRows.append({"Code": v["VPERIODCD"], "Label": v["VLABEL"], "Start": wib_date(v["DSTART"]).isoformat(),
                      "End": wib_date(v["DEND"]).isoformat(), "Status": sStatus,
                      "IsCurrent": v["VPERIODCD"] == vCur["VPERIODCD"],
                      "CloseBlock": close_block(pDb, v, sGo, sOldest), "ReopenBlock": reopen_block(pDb, v, sOldest),
                      "ClosedBy": vNames.get(v.get("ICLOSEDBY")),
                      "Closed": v["DCLOSED"].isoformat() if v.get("DCLOSED") else None,
                      "ReopenReason": v.get("VREOPENRSN"), "ReopenedBy": vNames.get(v.get("IREOPENBY")),
                      "AutoClosed": v.get("BAUTOCLOSE") == "Y",
                      "AutoCloseOn": auto_close_on(v, nGrace).isoformat() if sStatus == "OPEN" else None})
    # Periode yang dibuka: yang diminta, atau yang berikutnya perlu di-Close, atau periode berjalan
    sSel = pCode if any(r["Code"] == pCode for r in aRows) else next(
        (r["Code"] for r in reversed(aRows) if r["Status"] == "OPEN" and not r["IsCurrent"]), vCur["VPERIODCD"])
    vSel = next(r for r in aRows if r["Code"] == sSel)
    vP = _period(pDb, sSel)
    vSnaps = {d["IUSERID"]: d for d in pDb[snap.sCOL_SNAPS].find({"VPERIODCD": sSel, "BHISTORIC": {"$ne": "Y"}})}
    bSaved = 0 in vSnaps
    aIds = [u["IUSERID"] for u in aUsers]
    if bSaved:
        vSum = {i: _snap_row(vSnaps.get(i)) for i in aIds + [0]}
    else:  # pratinjau: angka yang akan disimpan bila di-Close sekarang
        aDocs = snap.build(pDb, vP, aIds)
        vSum = {d["IUSERID"]: _snap_row(d) for d in aDocs}
    vPrev = {d["IUSERID"]: d for d in pDb[snap.sCOL_SNAPS].find(
        {"VPERIODCD": prd.add_months(sSel, -1), "BHISTORIC": {"$ne": "Y"}})}
    aSummary = [dict(vSum[i] or {}, Name=vNames.get(i) if i else "Couple", UserId=i,
                     PrevTotal=out(to_dec(vPrev[i]["MTOTAL"])) if i in vPrev else None) for i in aIds + [0]]
    return {
        "GoLive": sGo, "Current": vCur["VPERIODCD"], "Periods": aRows,
        "TestToday": test_today().isoformat() if test_today() else None, "Selected": dict(vSel,
            Checklist=checklist(pDb, sSel, aUsers) if vSel["Status"] == "OPEN" else None,
            Reconcile=recon_rows(pDb, pUser, sSel, aUsers) if vSel["Status"] == "OPEN" else None,
            Summary=aSummary, SummarySaved=bSaved,
            WillReopen=[{"Code": v["VPERIODCD"], "Label": v["VLABEL"]} for v in reopen_chain(pDb, sSel)]
            if vSel["Status"] == "CLOSED" else []),
    }
