# =========================
# STORAGE (pemakaian database) & BERSIH-BERSIH
# Atlas Free cluster: batas 512 MB = dataSize + indexSize seluruh database (sama dengan cara Atlas menghitung).
#   view          : angka real-time (dbStats) + tambahan per bulan + 5 collection terbesar + pilihan bersih-bersih
#   daily_check   : job harian → simpan sampel harian, bersih-bersih otomatis, email bila melewati 90% / 95%
#   cleanup       : bersih-bersih manual (hanya log; tidak menyentuh data keuangan)
# Status: < 75% Healthy (hijau) · ≥ 75% Getting full (oranye) · ≥ 90% Almost full (merah)
# =========================
from datetime import date, timedelta
from html import escape

from core.audit import write_audit
from core.i18n import tr, vLangCtx
from core.mailer import MailError, send_mail
from core.settings import aALLOWED_DB, get_settings
from core.timeutil import now_utc, today_wib
from services.transaction.txn_common import TxnError

nLIMIT_BYTES = 512 * 1024 * 1024
nWARN, nALERT, nALERT2 = 75, 90, 95
nSAMPLES = 40                 # sampel harian yang disimpan (cukup untuk hitung tambahan per bulan)
nNOTIF_KEEP_DAYS = 90         # log email pengingat
nAUDIT_KEEP_DAYS = 730        # audit log (2 tahun)
sCOL_CFG = "MYFFAFIN_MSTCONFIGS"
sCOL_AUDIT = "MYFFAFIN_LOGAUDITS"
sCOL_NOTIF = "MYFFAFIN_LOGNOTIFS"
sCOL_OTP = "MYFFAFIN_TXNOTPS"
vNAMES = {
    "MYFFAFIN_TXNTRANS": "Income & expense", "MYFFAFIN_LOGAUDITS": "Activity log (audit)",
    "MYFFAFIN_TXNTRANSFRS": "Transfers", "MYFFAFIN_TXNGOALTRXS": "Savings goal entries",
    "MYFFAFIN_TXNSCHEDS": "Installment bills", "MYFFAFIN_TXNPAYMENTS": "Installment payments",
    "MYFFAFIN_HISSNAPS": "Period summaries", "MYFFAFIN_TXNRECURS": "Recurring items",
    "MYFFAFIN_TXNSPLITS": "Split bills", "MYFFAFIN_TXNPLANS": "Budgets / plans",
    "MYFFAFIN_LOGNOTIFS": "Email reminder log", "MYFFAFIN_TXNRECONS": "Balance checks (closing)",
    "MYFFAFIN_TXNOTPS": "Login codes (OTP)", "MYFFAFIN_MSTCATEGRS": "Categories",
    "MYFFAFIN_MSTPERIODS": "Periods", "MYFFAFIN_MSTWALLETS": "Wallets", "MYFFAFIN_MSTGOALS": "Savings goals",
    "MYFFAFIN_MSTINSTALLS": "Installment contracts", "MYFFAFIN_MSTRECURS": "Recurring templates",
    "MYFFAFIN_MSTUSERS": "Users", "MYFFAFIN_MSTCONFIGS": "Settings", "MYFFAFIN_MSTSEQS": "ID counters",
}


# nama data satu kata (tidak diterjemahkan otomatis karena bisa sama dengan nama modul)
vNAMES_ID = {"Transfers": "Transfer", "Categories": "Kategori", "Periods": "Periode", "Wallets": "Dompet",
             "Users": "Pengguna", "Settings": "Pengaturan"}


def _name_id(sName: str) -> str:
    return vNAMES_ID.get(sName, tr(sName)) if vLangCtx.get() == "ID" else sName


def status_of(nPct: float) -> dict:
    if nPct >= nALERT:
        return {"Level": "red", "Label": "Almost full"}
    if nPct >= nWARN:
        return {"Level": "orange", "Label": "Getting full"}
    return {"Level": "green", "Label": "Healthy"}


def _db_bytes(pDb) -> int:
    try:
        v = pDb.command("dbStats")
        return int(v.get("dataSize", 0)) + int(v.get("indexSize", 0))
    except Exception:  # perintah ditolak: jumlahkan per collection (perkiraan)
        return sum(x["Bytes"] for x in _coll_sizes(pDb))


def _cluster(pDb) -> dict:
    """Batas 512 MB berlaku untuk SELURUH cluster (semua database dijumlahkan), bukan per database.
    Bila Dev (DVMYFIN) & Prod (DBMYFIN) ada di cluster yang sama, keduanya ikut dihitung."""
    nMine = _db_bytes(pDb)
    aOther = []
    try:
        aNames = pDb.client.list_database_names()
    except Exception:  # tidak boleh melihat daftar database: pakai nama database aplikasi yang dikenal
        aNames = list(aALLOWED_DB)
    for sName in aNames:
        if sName in ("admin", "local", "config") or sName == pDb.name:
            continue
        try:
            v = pDb.client[sName].command("dbStats")
            nB = int(v.get("dataSize", 0)) + int(v.get("indexSize", 0))
        except Exception:
            continue
        if nB > 0:
            aOther.append({"Name": sName, "Bytes": nB})
    return {"Mine": nMine, "Other": aOther, "Total": nMine + sum(x["Bytes"] for x in aOther)}


def _used_bytes(pDb) -> int:
    return _cluster(pDb)["Total"]


def _coll_sizes(pDb) -> list[dict]:
    aOut = []
    for sName in pDb.list_collection_names():
        try:
            v = pDb.command("collStats", sName)
            nData, nCount = int(v.get("size", 0)), int(v.get("count", 0))
            nBytes = nData + int(v.get("totalIndexSize", 0))
        except Exception:  # perintah tidak tersedia: perkiraan dari ukuran dokumen
            nCount = pDb[sName].estimated_document_count()
            nData = nBytes = nCount * 400
        aOut.append({"Name": vNAMES.get(sName, sName.replace("MYFFAFIN_", "")), "Bytes": nBytes, "Docs": nCount,
                     "Col": sName, "DataBytes": nData})
    return sorted(aOut, key=lambda x: -x["Bytes"])


def _cfg(pDb) -> dict:
    return pDb[sCOL_CFG].find_one({"IUSERID": 0}) or {}


def _growth_per_month(aSamples: list[dict], nNow: int) -> int | None:
    """Tambahan per 30 hari dari sampel harian (butuh ≥ 7 hari data)."""
    if not aSamples:
        return None
    vOld = aSamples[0]
    nDays = (today_wib() - date.fromisoformat(vOld["K"])).days
    if nDays < 7:
        return None
    return round((nNow - int(vOld["B"])) * 30 / nDays)


def _cleanup_options(pDb, aSizes: list[dict]) -> list[dict]:
    vAvg = {x["Col"]: (x["Bytes"] // x["Docs"]) if x["Docs"] else 300 for x in aSizes}
    aOut = []
    for sKey, sCol, vFilter, sTitle, sEffect in _options(now_utc()):
        nCount = pDb[sCol].count_documents(vFilter)
        aOut.append({"Key": sKey, "Title": sTitle, "Effect": sEffect, "Count": nCount,
                     "Bytes": nCount * vAvg.get(sCol, 300)})
    return aOut


def _options(dNow) -> list[tuple]:
    return [
        ("otp", sCOL_OTP, {"DCREATED": {"$lt": dNow - timedelta(hours=1)}}, "Expired login codes (OTP)",
         "No effect: these codes can no longer be used. They are also removed automatically every hour."),
        ("notif90", sCOL_NOTIF, {"DSENT": {"$lt": dNow - timedelta(days=nNOTIF_KEEP_DAYS)}},
         "Email reminder log older than 90 days",
         "You can no longer see which reminders were sent before that date. Old bills will not be emailed again."),
        ("audit1y", sCOL_AUDIT, {"DLOGDT": {"$lt": dNow - timedelta(days=365)}}, "Activity log older than 1 year",
         "You can no longer trace who changed what before that date. Balances and reports do not change."),
        ("audit2y", sCOL_AUDIT, {"DLOGDT": {"$lt": dNow - timedelta(days=nAUDIT_KEEP_DAYS)}},
         "Activity log older than 2 years",
         "You can no longer trace who changed what before that date. Balances and reports do not change."),
    ]


def view(pDb) -> dict:
    vCl = _cluster(pDb)
    nUsed = vCl["Total"]
    nPct = round(nUsed * 100 / nLIMIT_BYTES, 2)
    vCfg = _cfg(pDb)
    aSizes = _coll_sizes(pDb)
    return {"UsedBytes": nUsed, "LimitBytes": nLIMIT_BYTES, "Pct": nPct, **status_of(nPct),
            "Database": pDb.name, "DatabaseBytes": vCl["Mine"], "OtherDatabases": vCl["Other"],
            "GrowthPerMonth": _growth_per_month(vCfg.get("ASTORSAMP") or [], nUsed),
            "Top": [{"Name": _name_id(x["Name"]), "Bytes": x["Bytes"], "Docs": x["Docs"]} for x in aSizes[:5]],
            "Cleanup": _cleanup_options(pDb, aSizes),
            "AlertSent": vCfg.get("VSTORALERT") or None,
            "AutoClean": f"Automatic every day: email reminder log older than {nNOTIF_KEEP_DAYS} days and activity log "
                         f"older than 2 years. Expired login codes are removed every hour."}


def cleanup(pDb, pUser: dict, sKey: str) -> dict:
    vOpt = {x[0]: x for x in _options(now_utc())}.get(sKey)
    if not vOpt:
        raise TxnError(422, "Unknown cleanup option")
    _, sCol, vFilter, sTitle, _ = vOpt
    nBefore = _used_bytes(pDb)
    nDel = pDb[sCol].delete_many(vFilter).deleted_count
    write_audit(pDb, pUser["IUSERID"], "STORAGE_CLEANUP", "STORAGE", None, {"Option": sTitle, "Deleted": nDel})
    return {"Deleted": nDel, "Title": sTitle, "UsedBefore": nBefore, "UsedAfter": _used_bytes(pDb)}


# =========================
# JOB HARIAN
# =========================
def _mail_all(pDb, sSubject: str, sText: str, sHtml: str) -> list[str]:
    aSent = []
    for vU in pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}):
        try:
            send_mail(vU["VEMAILPRI"], sSubject, sText, sHtml)
            aSent.append(vU["VUSERNAME"])
        except MailError:
            pass
    return aSent


def _alert_email(nPct: float, nUsed: int, aTop: list[dict]) -> tuple[str, str, str]:
    sUrl = get_settings().FRONTEND_ORIGIN.rstrip("/") + "/settings"
    sMb = f"{nUsed / 1048576:.1f} MB of 512 MB ({nPct:.1f}%)"
    sTop = ", ".join(f"{x['Name']} {x['Bytes'] / 1048576:.1f} MB" for x in aTop[:3])
    sSubject = f"myfinaa · storage almost full ({nPct:.0f}%)"
    sText = (f"The myfinaa database is almost full: {sMb}.\nLargest: {sTop}.\n\nWhen it reaches 100%, new "
             f"transactions can no longer be saved. Open Users & Settings → Storage to free up space:\n{sUrl}\n")
    sHtml = (f"<p>The myfinaa database is almost full: <b>{escape(sMb)}</b>.</p><p>Largest: {escape(sTop)}.</p>"
             "<p>When it reaches 100%, new transactions can no longer be saved.</p>"
             f"<p><a href='{sUrl}' style='background:#3B82F6;color:#fff;padding:10px 16px;border-radius:8px;"
             "text-decoration:none'>Open Storage settings</a></p>")
    return sSubject, sText, sHtml


def daily_check(pDb) -> dict:
    dNow = now_utc()
    # 1) bersih-bersih otomatis (bukan data keuangan)
    nNotif = pDb[sCOL_NOTIF].delete_many({"DSENT": {"$lt": dNow - timedelta(days=nNOTIF_KEEP_DAYS)}}).deleted_count
    nAudit = pDb[sCOL_AUDIT].delete_many({"DLOGDT": {"$lt": dNow - timedelta(days=nAUDIT_KEEP_DAYS)}}).deleted_count
    # 2) sampel harian (1 per hari, maks nSAMPLES)
    nUsed = _used_bytes(pDb)
    nPct = nUsed * 100 / nLIMIT_BYTES
    vCfg = _cfg(pDb)
    dToday = today_wib().isoformat()
    aS = [s for s in (vCfg.get("ASTORSAMP") or []) if s.get("K") != dToday]
    aS = (aS + [{"K": dToday, "D": now_utc(), "B": nUsed}])[-nSAMPLES:]
    # 3) email sekali saat pertama melewati 90%, sekali lagi di 95%; status di-reset bila turun di bawah 90%
    sSent = vCfg.get("VSTORALERT") or ""
    sNew, aMailed = sSent, []
    sLevel = "95" if nPct >= nALERT2 else "90" if nPct >= nALERT else ""
    if not sLevel:
        sNew = ""
    elif int(sLevel) > int(sSent or 0):
        aMailed = _mail_all(pDb, *_alert_email(nPct, nUsed, _coll_sizes(pDb)))
        if aMailed:
            sNew = sLevel
            write_audit(pDb, None, "STORAGE_ALERT", "STORAGE", None, {"Pct": round(nPct, 1), "To": aMailed})
    pDb[sCOL_CFG].update_one({"IUSERID": 0}, {"$set": {"ASTORSAMP": aS, "VSTORALERT": sNew or None}})
    return {"Pct": round(nPct, 2), "Cleaned": {"NotifLog": nNotif, "AuditLog": nAudit}, "AlertEmail": aMailed}
