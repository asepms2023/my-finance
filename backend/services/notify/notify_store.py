# =========================
# NOTIFIKASI (lonceng di aplikasi) + antrean email
# Koleksi MYFFAFIN_TXNNOTIFS { INOTIFID, IUSERID, VKIND, VCODE, OPARAMS, VPATH, VKEY, BAPP Y|N,
#   VEMLST PENDING|SENT|NONE, DEMLSENT, DREAD, DCREATED } - disimpan 14 hari lalu dihapus otomatis.
# - emit(): satu notifikasi untuk satu user. Jenis yang dimatikan di aplikasi tidak tampil di lonceng; email
#   PENDING dikirim job harian 07:00 (atau langsung untuk keamanan & pengingat split bill).
# - Anti-dobel jangka panjang lewat MYFFAFIN_LOGNOTIFS (kunci yang pernah dibuat tidak dibuat lagi).
# - scan(): pengingat terjadwal (notify_collect) dihitung ulang paling sering 1x per jam per user, saat lonceng dibuka
#   atau oleh job harian.
# =========================
from datetime import timedelta

from pymongo.errors import DuplicateKeyError

from core.i18n import vLangCtx
from core.sequence import next_seq
from core.timeutil import now_utc, to_wib
from core.auth_deps import as_aware
from services.notify import notify_collect as nc
from services.notify import notify_kinds as nk
from services.notify import notify_text as nt

sCOL = "MYFFAFIN_TXNNOTIFS"
nKEEP_DAYS = 14
nSCAN_MINUTES = 60
nLIST = 40
_vReady = {"Idx": False}


def ensure_indexes(pDb) -> None:
    if _vReady["Idx"]:
        return
    try:
        pDb[sCOL].create_index("DCREATED", expireAfterSeconds=nKEEP_DAYS * 86400, name="ttl_14d")
        pDb[sCOL].create_index([("IUSERID", 1), ("VKEY", 1)], unique=True, name="uq_user_key")
        pDb[sCOL].create_index([("IUSERID", 1), ("DCREATED", -1)], name="user_created")
    except Exception:  # noqa: BLE001 - index sudah ada / mongomock: tidak menghalangi
        pass
    _vReady["Idx"] = True


def emit(pDb, iUserId: int, sKind: str, sCode: str, pParams: dict, sPath: str | None, pKeys: list[str],
         pPrefs: dict | None = None) -> dict | None:
    """Buat notifikasi bila kuncinya belum pernah dibuat. -> dokumen baru, atau None (sudah ada / jenis dimatikan)."""
    ensure_indexes(pDb)
    vPref = (pPrefs or nk.prefs(pDb, iUserId)).get(sKind) or {"App": True, "Email": False}
    if nc.sent_keys(pDb, pKeys) >= set(pKeys):
        return None
    dNow = now_utc()
    for sKey in pKeys:  # tandai semua kunci (mis. H3, H1, H0 yang jatuh bersamaan) agar tidak dibuat lagi
        if not pDb[nc.sCOL_N].find_one({"VNOTIFKEY": sKey}, {"_id": 1}):
            pDb[nc.sCOL_N].insert_one({"INOTIFID": next_seq(pDb, "SE_LOGNOTIFS"), "VNOTIFKEY": sKey,
                                       "IUSERID": iUserId, "DSENT": dNow})
    if not vPref["App"] and not vPref["Email"]:
        return None
    vDoc = {"INOTIFID": next_seq(pDb, "SE_TXNNOTIFS"), "IUSERID": iUserId, "VKIND": sKind, "VCODE": sCode,
            "OPARAMS": pParams, "VPATH": sPath, "VKEY": pKeys[-1], "BAPP": "Y" if vPref["App"] else "N",
            "VEMLST": "PENDING" if vPref["Email"] else "NONE", "DEMLSENT": None, "DREAD": None, "DCREATED": dNow}
    try:
        pDb[sCOL].insert_one(vDoc)
    except DuplicateKeyError:
        return None
    return vDoc


def scan(pDb, pUser: dict, bForce: bool = False) -> int:
    """Masukkan pengingat terjadwal yang baru. -> jumlah notifikasi baru."""
    iMe = pUser["IUSERID"]
    vCfg = pDb[nk.sCOL_CFG].find_one({"IUSERID": iMe}) or {}
    dLast = as_aware(vCfg.get("DNOTIFSCAN"))
    dNow = now_utc()
    if not bForce and dLast and dNow - dLast < timedelta(minutes=nSCAN_MINUTES):
        return 0
    pDb[nk.sCOL_CFG].update_one({"IUSERID": iMe}, {"$set": {"DNOTIFSCAN": dNow}})
    vPref = nk.prefs(pDb, iMe, vCfg)
    aOn = {k for k, v in vPref.items() if k != "_Email" and (v["App"] or v["Email"])}
    n = 0
    for x in nc.digest(pDb, pUser, pKinds=aOn):
        if emit(pDb, iMe, x["Kind"], x["Code"], x["Params"], x["Path"], x["Keys"], vPref):
            n += 1
    return n


def _out(v: dict, sLang: str) -> dict:
    sSev, sTitle, sText = nt.render(v["VCODE"], v.get("OPARAMS"), sLang)
    return {"Id": v["INOTIFID"], "Kind": v["VKIND"], "Code": v["VCODE"], "Sev": sSev, "Title": sTitle, "Text": sText,
            "Path": v.get("VPATH"), "Created": to_wib(v["DCREATED"]).isoformat(), "Read": bool(v.get("DREAD"))}


def _fresh(pUserId: int) -> dict:
    return {"IUSERID": pUserId, "BAPP": "Y", "DCREATED": {"$gte": now_utc() - timedelta(days=nKEEP_DAYS)}}


def inbox(pDb, pUser: dict) -> dict:
    ensure_indexes(pDb)
    scan(pDb, pUser)
    vQ = _fresh(pUser["IUSERID"])
    sLang = vLangCtx.get()
    aRows = list(pDb[sCOL].find(vQ).sort([("DCREATED", -1), ("INOTIFID", -1)]).limit(nLIST))
    return {"Unread": pDb[sCOL].count_documents(dict(vQ, DREAD=None)), "KeepDays": nKEEP_DAYS,
            "Items": [_out(v, sLang) for v in aRows]}


def count(pDb, pUser: dict) -> dict:
    ensure_indexes(pDb)
    scan(pDb, pUser)
    return {"Unread": pDb[sCOL].count_documents(dict(_fresh(pUser["IUSERID"]), DREAD=None))}


def mark_read(pDb, pUser: dict, pIds: list[int] | None) -> dict:
    vQ = {"IUSERID": pUser["IUSERID"], "DREAD": None}
    if pIds is not None:
        vQ["INOTIFID"] = {"$in": [int(i) for i in pIds][:200]}
    n = pDb[sCOL].update_many(vQ, {"$set": {"DREAD": now_utc()}}).modified_count
    return {"Marked": n}


def cleanup(pDb) -> int:
    """Cadangan TTL index (dan untuk database uji tanpa TTL)."""
    return pDb[sCOL].delete_many({"DCREATED": {"$lt": now_utc() - timedelta(days=nKEEP_DAYS)}}).deleted_count
