# =========================
# JENIS NOTIFIKASI + PEMETAAN PER USER (satu pengaturan untuk lonceng & email)
# - Setiap jenis: saklar Aktif + slot. Tiap slot punya pilihan Aplikasi (lonceng) dan Email.
#   DUE   : jenis yang punya jatuh tempo -> slot H7, H5, H3, H2, H1, H0 (Hari-H), LATE (terlambat, sekali)
#   EVENT : tidak punya jatuh tempo -> slot NOW (saat terjadi / seketika)
#   CAP   : Expense Cap -> slot 80 (terpakai 80%) dan 100 (terlewati)
# - Disimpan di MYFFAFIN_MSTCONFIGS.ONOTIFPREF per user: { KIND: {"On": "Y"|"N", "S": {SLOT: "AE"|"A"|"E"|""}} }.
#   Yang belum pernah diatur memakai bawaan di bawah. Cicilan & kartu kredit: bawaan dari pengaturan lama
#   "Pengingat email jatuh tempo" (ANOTIFDAYS) supaya pilihan yang sudah ada tidak hilang.
# - BNOTIFEML = saklar utama email: "N" -> semua email mati kecuali keamanan & kode reset password.
# - SECURITY terkunci: selalu aktif, lonceng + email.
# =========================
from core.audit import write_audit
from core.timeutil import now_utc

sCOL_CFG = "MYFFAFIN_MSTCONFIGS"
aDUE_SLOTS = ["H7", "H5", "H3", "H2", "H1", "H0", "LATE"]
vDAYS = {"H7": 7, "H5": 5, "H3": 3, "H2": 2, "H1": 1, "H0": 0}

# (Kind, Group, Mode, slot yang boleh, bawaan {slot: "AE"/"A"/"E"}, terkunci)
aKINDS = [
    ("BILL", "BILLS", "DUE", aDUE_SLOTS, None, False),             # bawaan dari ANOTIFDAYS
    ("CARD", "BILLS", "DUE", aDUE_SLOTS[:-1], None, False),        # kartu kredit: tidak ada "terlambat"
    ("RECUR", "BILLS", "DUE", aDUE_SLOTS, {"H0": "AE"}, False),
    ("TERM", "GOALS", "DUE", aDUE_SLOTS, {"H3": "AE", "LATE": "AE"}, False),
    ("AGENDA", "GOALS", "DUE", aDUE_SLOTS, {"H3": "AE", "LATE": "AE"}, False),
    ("SETOR", "GOALS", "EVENT", ["NOW"], {"NOW": "AE"}, False),
    ("CAP", "BUDGET", "CAP", ["80", "100"], {"80": "A", "100": "AE"}, False),
    ("CLOSE", "BUDGET", "EVENT", ["NOW"], {"NOW": "AE"}, False),
    ("PARTNER", "PARTNER", "EVENT", ["NOW"], {"NOW": "A"}, False),
    ("REMIND", "PARTNER", "EVENT", ["NOW"], {"NOW": "AE"}, False),
    ("STORAGE", "SYSTEM", "EVENT", ["NOW"], {"NOW": "AE"}, False),
    ("SECURITY", "SYSTEM", "EVENT", ["NOW"], {"NOW": "AE"}, True),
]
vKIND = {k[0]: k for k in aKINDS}


def _cfg(pDb, pUserId: int) -> dict:
    return pDb[sCOL_CFG].find_one({"IUSERID": pUserId}) or {}


def _bill_default(pDb) -> dict:
    from services.period import period_service as prd
    aDays = prd.get_global_config(pDb).get("ANOTIFDAYS") or [3, 1, 0]
    return {f"H{int(n)}": "AE" for n in aDays if f"H{int(n)}" in vDAYS}


def _saved_kind(pDb, sKind: str, vSaved: dict, vBill: dict | None) -> tuple[bool, dict]:
    """-> (aktif, {slot: "AE".. }) untuk satu jenis, sudah memakai bawaan bila belum diatur."""
    _, _, _, aSlots, vDef, bLock = vKIND[sKind]
    if vDef is None:
        vDef = vBill if vBill is not None else _bill_default(pDb)
    v = vSaved.get(sKind)
    if bLock:
        return True, dict(vDef)
    if not v:
        return True, dict(vDef)
    if "S" not in v:  # format lama {"A": "Y", "E": "N"}: terapkan ke slot bawaan
        sCh = ("A" if v.get("A", "Y") == "Y" else "") + ("E" if v.get("E", "Y") == "Y" else "")
        return bool(sCh), {k: sCh for k in vDef} if sCh else dict(vDef)
    return v.get("On", "Y") == "Y", {k: s for k, s in (v.get("S") or {}).items() if k in aSlots}


def prefs(pDb, pUserId: int, pCfg: dict | None = None) -> dict:
    """{KIND: {"On": bool, "Slots": {slot: {"App": bool, "Email": bool}}}} + "_Email" (saklar utama).
    Email efektif = saklar utama AND slot (keamanan selalu)."""
    vCfg = pCfg if pCfg is not None else _cfg(pDb, pUserId)
    vSaved = vCfg.get("ONOTIFPREF") or {}
    bMaster = vCfg.get("BNOTIFEML", "Y") == "Y"
    vBill = _bill_default(pDb)
    vOut = {"_Email": bMaster}
    for sKind, *_rest in aKINDS:
        bOn, vS = _saved_kind(pDb, sKind, vSaved, vBill)
        bLock = vKIND[sKind][5]
        vOut[sKind] = {"On": bOn, "Slots": {k: {"App": bOn and "A" in s, "Email": bOn and "E" in s and (bMaster or bLock)}
                                            for k, s in vS.items()}}
    return vOut


def active(vPref: dict, sKind: str) -> bool:
    v = vPref.get(sKind) or {}
    return bool(v.get("On")) and any(x["App"] or x["Email"] for x in v.get("Slots", {}).values())


def channels(vPref: dict, sKind: str, aSlots: list[str]) -> tuple[bool, bool]:
    """Lonceng / email untuk notifikasi yang mewakili slot-slot ini."""
    vS = (vPref.get(sKind) or {}).get("Slots", {})
    return (any((vS.get(s) or {}).get("App") for s in aSlots), any((vS.get(s) or {}).get("Email") for s in aSlots))


def view(pDb, pUserId: int) -> dict:
    vCfg = _cfg(pDb, pUserId)
    vSaved = vCfg.get("ONOTIFPREF") or {}
    vBill = _bill_default(pDb)
    aOut = []
    for sKind, sGroup, sMode, aSlots, _, bLock in aKINDS:
        bOn, vS = _saved_kind(pDb, sKind, vSaved, vBill)
        aOut.append({"Kind": sKind, "Group": sGroup, "Mode": sMode, "Locked": bLock, "On": bOn, "SlotsAllowed": aSlots,
                     "Slots": {k: {"App": "A" in vS.get(k, ""), "Email": "E" in vS.get(k, "")} for k in aSlots}})
    return {"Email": vCfg.get("BNOTIFEML", "Y") == "Y", "Kinds": aOut}


def save(pDb, pUser: dict, bEmail: bool, pKinds: dict) -> dict:
    """pKinds: {KIND: {"on": bool, "slots": {SLOT: {"app": bool, "email": bool}}}} (jenis yang tidak dikirim tetap)."""
    from services.transaction.txn_common import TxnError
    vCfg = _cfg(pDb, pUser["IUSERID"])
    vSaved = dict(vCfg.get("ONOTIFPREF") or {})
    vOld = view(pDb, pUser["IUSERID"])
    vBill = _bill_default(pDb)
    for sKind, v in (pKinds or {}).items():
        if sKind not in vKIND:
            raise TxnError(422, "Unknown notification type")
        _, _, _, aSlots, _, bLock = vKIND[sKind]
        if bLock:
            continue  # keamanan tidak bisa diubah
        _, vCur = _saved_kind(pDb, sKind, vSaved, vBill)
        for sSlot, c in (v.get("slots") or {}).items():
            if sSlot not in aSlots:
                raise TxnError(422, "This notification type has no due date")
            vCur[sSlot] = ("A" if c.get("app") else "") + ("E" if c.get("email") else "")
        vSaved[sKind] = {"On": "Y" if v.get("on", True) else "N", "S": {k: s for k, s in vCur.items() if k in aSlots}}
    if not vCfg:
        from services.settings.settings_service import _user_config
        _user_config(pDb, pUser["IUSERID"])
    pDb[sCOL_CFG].update_one({"IUSERID": pUser["IUSERID"]},
                             {"$set": {"ONOTIFPREF": vSaved, "BNOTIFEML": "Y" if bEmail else "N", "DUPDATED": now_utc()}})
    vNew = view(pDb, pUser["IUSERID"])
    vDiff = {}
    if vOld["Email"] != vNew["Email"]:
        vDiff["Email"] = [vOld["Email"], vNew["Email"]]
    for a, b in zip(vOld["Kinds"], vNew["Kinds"]):
        if (a["On"], a["Slots"]) != (b["On"], b["Slots"]):
            vDiff[a["Kind"]] = {"On": [a["On"], b["On"]],
                                "Slots": {k: [a["Slots"][k], b["Slots"][k]] for k in a["Slots"] if a["Slots"][k] != b["Slots"][k]}}
    if vDiff:
        write_audit(pDb, pUser["IUSERID"], "NOTIF_PREFS", "CONFIG", pUser["IUSERID"], vDiff)
    return vNew
