# =========================
# JENIS NOTIFIKASI + PILIHAN ON/OFF PER USER
# - Setiap jenis punya saklar Aplikasi (lonceng) dan Email, disimpan per user di MYFFAFIN_MSTCONFIGS.ONOTIFPREF
#   { KIND: {"A": "Y"|"N", "E": "Y"|"N"} }. Yang belum pernah diatur memakai bawaan di bawah.
# - BNOTIFEML (sudah ada) = saklar utama email: "N" -> semua email mati kecuali keamanan & kode reset password.
# - SECURITY terkunci: selalu masuk lonceng dan email.
# =========================
from core.audit import write_audit
from core.timeutil import now_utc

sCOL_CFG = "MYFFAFIN_MSTCONFIGS"

# (Kind, Group, App bawaan, Email bawaan, Terkunci)
aKINDS = [
    ("BILL", "BILLS", True, True, False),      # cicilan & PayLater
    ("CARD", "BILLS", True, True, False),      # tagihan kartu kredit
    ("RECUR", "BILLS", True, True, False),     # transaksi berulang perlu dikonfirmasi
    ("TERM", "GOALS", True, True, False),      # termin bayar vendor (H-3, terlambat)
    ("AGENDA", "GOALS", True, True, False),    # agenda Persiapan (H-3, terlambat)
    ("SETOR", "GOALS", True, True, False),     # dana Setoran kurang
    ("CAP", "BUDGET", True, False, False),     # Expense Cap 80% / terlewati
    ("CLOSE", "BUDGET", True, True, False),    # Period Closing
    ("PARTNER", "PARTNER", True, False, False),  # split bill baru, transfer masuk dari pasangan
    ("REMIND", "PARTNER", True, True, False),  # tombol "ingatkan" split bill dari pasangan
    ("STORAGE", "SYSTEM", True, True, False),  # database hampir penuh
    ("SECURITY", "SYSTEM", True, True, True),  # login baru dengan password, password berubah
]
vKIND = {k[0]: k for k in aKINDS}


def _cfg(pDb, pUserId: int) -> dict:
    return pDb[sCOL_CFG].find_one({"IUSERID": pUserId}) or {}


def prefs(pDb, pUserId: int, pCfg: dict | None = None) -> dict:
    """{KIND: {"App": bool, "Email": bool}} + "_Email" (saklar utama). Email efektif = utama AND jenis."""
    vCfg = pCfg if pCfg is not None else _cfg(pDb, pUserId)
    vSaved = vCfg.get("ONOTIFPREF") or {}
    bMaster = vCfg.get("BNOTIFEML", "Y") == "Y"
    vOut = {"_Email": bMaster}
    for sKind, _, bApp, bEml, bLock in aKINDS:
        v = vSaved.get(sKind) or {}
        if bLock:
            vOut[sKind] = {"App": True, "Email": True}
            continue
        vOut[sKind] = {"App": v.get("A", "Y" if bApp else "N") == "Y",
                       "Email": bMaster and v.get("E", "Y" if bEml else "N") == "Y"}
    return vOut


def view(pDb, pUserId: int) -> dict:
    vCfg = _cfg(pDb, pUserId)
    vSaved = vCfg.get("ONOTIFPREF") or {}
    aOut = []
    for sKind, sGroup, bApp, bEml, bLock in aKINDS:
        v = vSaved.get(sKind) or {}
        aOut.append({"Kind": sKind, "Group": sGroup, "Locked": bLock,
                     "App": True if bLock else v.get("A", "Y" if bApp else "N") == "Y",
                     "Email": True if bLock else v.get("E", "Y" if bEml else "N") == "Y"})
    return {"Email": vCfg.get("BNOTIFEML", "Y") == "Y", "Kinds": aOut}


def save(pDb, pUser: dict, bEmail: bool, pKinds: dict) -> dict:
    """pKinds: {KIND: {"app": bool, "email": bool}} (jenis yang tidak dikirim tidak berubah)."""
    from services.transaction.txn_common import TxnError
    vCfg = _cfg(pDb, pUser["IUSERID"])
    vSaved = dict(vCfg.get("ONOTIFPREF") or {})
    vOld = view(pDb, pUser["IUSERID"])
    for sKind, v in (pKinds or {}).items():
        if sKind not in vKIND:
            raise TxnError(422, "Unknown notification type")
        if vKIND[sKind][4]:
            continue  # keamanan tidak bisa dimatikan
        vSaved[sKind] = {"A": "Y" if v.get("app") else "N", "E": "Y" if v.get("email") else "N"}
    vSet = {"ONOTIFPREF": vSaved, "BNOTIFEML": "Y" if bEmail else "N", "DUPDATED": now_utc()}
    if vCfg:
        pDb[sCOL_CFG].update_one({"IUSERID": pUser["IUSERID"]}, {"$set": vSet})
    else:
        from services.settings.settings_service import _user_config
        _user_config(pDb, pUser["IUSERID"])
        pDb[sCOL_CFG].update_one({"IUSERID": pUser["IUSERID"]}, {"$set": vSet})
    vNew = view(pDb, pUser["IUSERID"])
    vDiff = {}
    if vOld["Email"] != vNew["Email"]:
        vDiff["Email"] = [vOld["Email"], vNew["Email"]]
    for a, b in zip(vOld["Kinds"], vNew["Kinds"]):
        if (a["App"], a["Email"]) != (b["App"], b["Email"]):
            vDiff[a["Kind"]] = [[a["App"], a["Email"]], [b["App"], b["Email"]]]
    if vDiff:
        write_audit(pDb, pUser["IUSERID"], "NOTIF_PREFS", "CONFIG", pUser["IUSERID"], vDiff)
    return vNew
