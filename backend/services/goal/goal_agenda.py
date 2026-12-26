# =========================
# PERSIAPAN (AGENDA) GOAL - untuk goal yang punya Hari-H (VEVENTDT)
# - Satu agenda: judul, target tanggal (wajib), tanggal mulai (opsional), PIC (u<id> / BOTH / kosong),
#   item anggaran terkait (opsional), catatan, status OPEN / DONE (+ tanggal selesai)
# - Target dimundurkan -> alasan wajib; riwayat perubahan tanggal disimpan (AHIST)
# - Import / export sheet "Persiapan": dicocokkan lewat judul agenda (huruf besar/kecil & spasi diabaikan)
# =========================
import io
import re
from datetime import date, datetime

from core.audit import write_audit
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib
from services.goal import goal_items as gi
from services.goal.goal_service import sCOL_G
from services.transaction.txn_common import TxnError, partner_of

sCOL_A = "MYFFAFIN_TXNGOALAGENDA"
nMAX = 300
vMON = {"jan": 1, "januari": 1, "january": 1, "feb": 2, "februari": 2, "february": 2, "mar": 3, "maret": 3,
        "march": 3, "apr": 4, "april": 4, "mei": 5, "may": 5, "jun": 6, "juni": 6, "june": 6, "jul": 7, "juli": 7,
        "july": 7, "agu": 8, "agt": 8, "agustus": 8, "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
        "okt": 10, "oktober": 10, "oct": 10, "october": 10, "nov": 11, "november": 11, "des": 12, "desember": 12,
        "dec": 12, "december": 12}


# =========================
# NILAI
# =========================
def parse_date(v) -> date | None:
    """'2027-01-15', '15/01/2027', '15-1-2027', '15 Jan 2027', '05 Mei 2027', tanggal Excel -> date. Kosong -> None."""
    if v is None or v == "":
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    s = " ".join(str(v).strip().lower().replace(",", " ").split())
    if m := re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ].*)?", s):
        y, mo, d = int(m[1]), int(m[2]), int(m[3])
    elif m := re.fullmatch(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})", s):
        d, mo, y = int(m[1]), int(m[2]), int(m[3])
    elif m := re.fullmatch(r"(?:[a-z]+ )?(\d{1,2}) ([a-z]+)\.? (\d{4})", s):
        d, mo, y = int(m[1]), vMON.get(m[2], 0), int(m[3])
    else:
        raise ValueError(str(v))
    try:
        return date(y, mo, d)
    except ValueError:
        raise ValueError(str(v)) from None


def _people(pDb, pUser: dict, pGoal: dict) -> list[dict]:
    aIds = [pUser["IUSERID"]]
    if pGoal["VSCOPE"] == "JOINT" and (vP := partner_of(pDb, pUser)):
        aIds.append(vP["IUSERID"])
    vU = {u["IUSERID"]: u for u in pDb["MYFFAFIN_MSTUSERS"].find({"IUSERID": {"$in": aIds}})}
    return [{"UserId": i, "Name": vU[i].get("VDISPNAME") or vU[i]["VUSERNAME"], "User": vU[i]["VUSERNAME"]}
            for i in aIds if i in vU]


def _pic(pVal, aPeople: list[dict]) -> str | None:
    s = str(pVal or "").strip()
    if not s:
        return None
    if s == "BOTH" and len(aPeople) > 1:
        return "BOTH"
    if s.startswith("u") and s[1:].isdigit() and any(p["UserId"] == int(s[1:]) for p in aPeople):
        return s
    raise TxnError(422, "Choose who is in charge")


def pic_from_text(pText, aPeople: list[dict]) -> tuple[str | None, bool]:
    """'Asep (Rek #1)' -> ('u1', ada sisa); 'Anti & Asep' -> ('BOTH', False); 'Semua Vendor' -> ('BOTH', True).
    Sisa = ada kata selain nama (dipindah ke catatan oleh pemanggil)."""
    s = " ".join(str(pText or "").lower().split())
    if not s:
        return None, False
    aHit, sRest = [], s
    for p in aPeople:
        aTok = {x for x in re.split(r"[\s.]+", f"{p['Name']} {p['User']}".lower()) if len(x) >= 3}
        for x in aTok:
            if re.search(rf"\b{re.escape(x)}\b", sRest):
                if p["UserId"] not in aHit:
                    aHit.append(p["UserId"])
                sRest = re.sub(rf"\b{re.escape(x)}\b", " ", sRest)
    bBoth = bool(re.search(r"\b(berdua|bersama|semua|kita|both|all)\b", sRest))
    sRest = re.sub(r"\b(berdua|bersama|kita|both|dan|and|m)\b|[&+,/()-]", " ", sRest).strip()
    if len(aHit) >= 2 or (bBoth and len(aPeople) > 1):
        return "BOTH", bool(sRest)
    if aHit:
        return f"u{aHit[0]}", bool(sRest)
    return None, True


# =========================
# CRUD
# =========================
def _goal_ev(pDb, pUser: dict, pGoalId: int) -> dict:
    vGoal = gi._goal(pDb, pUser, pGoalId)  # noqa: SLF001
    if not vGoal.get("VEVENTDT"):
        raise TxnError(409, "Set the event date of this goal first (Edit goal → Event day)")
    return vGoal


def _agenda(pDb, pUser: dict, pId: int) -> tuple[dict, dict]:
    vA = pDb[sCOL_A].find_one({"IAGENDAID": pId})
    if not vA:
        raise TxnError(404, "Agenda not found")
    return vA, _goal_ev(pDb, pUser, vA["IGOALID"])


def _clean(pDb, pUser: dict, pGoal: dict, pIn: dict) -> dict:
    sTitle = " ".join(str(pIn.get("title") or "").split())
    if not 1 <= len(sTitle) <= 120:
        raise TxnError(422, "Agenda must be 1-120 characters")
    try:
        dTarget = parse_date(pIn.get("target"))
        dStart = parse_date(pIn.get("start"))
    except ValueError:
        raise TxnError(422, "Date is invalid") from None
    if not dTarget:
        raise TxnError(422, "Choose the target date")
    if dStart and dStart > dTarget:
        raise TxnError(422, "Start date must be on or before the target date")
    iItem = pIn.get("itemId")
    if iItem not in (None, "", 0):
        vI = pDb[gi.sCOL_I].find_one({"IITEMID": int(iItem), "IGOALID": pGoal["IGOALID"]})
        if not vI:
            raise TxnError(404, "Budget item not found")
        iItem = vI["IITEMID"]
    else:
        iItem = None
    return {"VTITLE": sTitle, "DTARGET": dTarget.isoformat(), "DSTART": dStart.isoformat() if dStart else None,
            "VPIC": _pic(pIn.get("pic"), _people(pDb, pUser, pGoal)), "IGITEMID": iItem,
            "VNOTE": (str(pIn.get("note") or "").strip()[:300] or None)}


def _assert_unique(pDb, pGoalId: int, sTitle: str, pExcept: int | None = None) -> None:
    vQ = {"IGOALID": pGoalId, "VTITLE": {"$regex": rf"^\s*{re.escape(sTitle)}\s*$", "$options": "i"}}
    if pExcept:
        vQ["IAGENDAID"] = {"$ne": pExcept}
    if pDb[sCOL_A].find_one(vQ, {"_id": 1}):
        raise TxnError(409, f"'{sTitle}' is already on the agenda. Edit that one, or use a different name.")


def create(pDb, pUser: dict, pGoalId: int, pIn: dict) -> dict:
    vGoal = _goal_ev(pDb, pUser, pGoalId)
    if pDb[sCOL_A].count_documents({"IGOALID": pGoalId}) >= nMAX:
        raise TxnError(409, f"An agenda can have at most {nMAX} items")
    vF = _clean(pDb, pUser, vGoal, pIn)
    _assert_unique(pDb, pGoalId, vF["VTITLE"])
    bDone = bool(pIn.get("done"))
    dNow = now_utc()
    vDoc = dict(vF, IAGENDAID=next_seq(pDb, "SE_TXNGOALAGENDA"), IGOALID=pGoalId,
                VSTATUS="DONE" if bDone else "OPEN", DDONE=_done_date(pIn.get("doneDate")) if bDone else None,
                AHIST=[], DCREATED=dNow, DUPDATED=dNow, ICREATBY=pUser["IUSERID"], IUPDBY=pUser["IUSERID"])
    pDb[sCOL_A].insert_one(vDoc)
    write_audit(pDb, pUser["IUSERID"], "GOAL_AGENDA_ADDED", "GOAL", pGoalId, {"Agenda": vDoc["IAGENDAID"]})
    return {"AgendaId": vDoc["IAGENDAID"]}


def _done_date(pVal) -> str:
    try:
        d = parse_date(pVal)
    except ValueError:
        raise TxnError(422, "Date is invalid") from None
    dToday = today_wib()
    if d and d > dToday:
        raise TxnError(422, "The done date cannot be in the future")
    return (d or dToday).isoformat()


def update(pDb, pUser: dict, pId: int, pIn: dict, sAudit: str = "GOAL_AGENDA_UPDATED") -> dict:
    vA, vGoal = _agenda(pDb, pUser, pId)
    vF = _clean(pDb, pUser, vGoal, pIn)
    if vF["VTITLE"].lower() != vA["VTITLE"].lower():
        _assert_unique(pDb, vA["IGOALID"], vF["VTITLE"], pId)
    vSet = dict(vF, DUPDATED=now_utc(), IUPDBY=pUser["IUSERID"])
    vPush = None
    if vF["DTARGET"] != vA["DTARGET"]:
        sReason = " ".join(str(pIn.get("reason") or "").split())[:200]
        if vF["DTARGET"] > vA["DTARGET"] and not sReason:
            raise TxnError(422, "Write the reason it is moved later")
        vPush = {"From": vA["DTARGET"], "To": vF["DTARGET"], "Reason": sReason or None,
                 "By": pUser["IUSERID"], "At": now_utc()}
    pDb[sCOL_A].update_one({"IAGENDAID": pId}, {"$set": vSet, **({"$push": {"AHIST": vPush}} if vPush else {})})
    write_audit(pDb, pUser["IUSERID"], sAudit, "GOAL", vA["IGOALID"],
                {"Agenda": pId, **({"From": vA["DTARGET"], "To": vF["DTARGET"]} if vPush else {})})
    return {"AgendaId": pId}


def set_done(pDb, pUser: dict, pId: int, bDone: bool, pDate=None) -> None:
    vA, _ = _agenda(pDb, pUser, pId)
    vSet = {"VSTATUS": "DONE", "DDONE": _done_date(pDate)} if bDone else {"VSTATUS": "OPEN", "DDONE": None}
    pDb[sCOL_A].update_one({"IAGENDAID": pId}, {"$set": dict(vSet, DUPDATED=now_utc(), IUPDBY=pUser["IUSERID"])})
    write_audit(pDb, pUser["IUSERID"], "GOAL_AGENDA_DONE" if bDone else "GOAL_AGENDA_REOPENED", "GOAL",
                vA["IGOALID"], {"Agenda": pId})


def delete(pDb, pUser: dict, pId: int) -> None:
    vA, _ = _agenda(pDb, pUser, pId)
    pDb[sCOL_A].delete_one({"IAGENDAID": pId})
    write_audit(pDb, pUser["IUSERID"], "GOAL_AGENDA_DELETED", "GOAL", vA["IGOALID"],
                {"Agenda": pId, "Title": vA["VTITLE"]})


# =========================
# DAFTAR
# =========================
def list_agenda(pDb, pUser: dict, pGoalId: int) -> dict:
    vGoal = pDb[sCOL_G].find_one({"IGOALID": pGoalId})
    if not vGoal or (vGoal["VSCOPE"] != "JOINT" and vGoal["IOWNERID"] != pUser["IUSERID"]):
        raise TxnError(404, "Goal not found")
    aPeople = _people(pDb, pUser, vGoal)
    vName = {f"u{p['UserId']}": p["Name"] for p in aPeople}
    vName["BOTH"] = "BOTH"
    vPath = {}
    aNodes = list(pDb[gi.sCOL_I].find({"IGOALID": pGoalId}, {"IITEMID": 1, "IPARENTID": 1, "VITEMNM": 1}))
    vById = {n["IITEMID"]: n for n in aNodes}

    def path(i):
        a, n = [], vById.get(i)
        while n:
            a.append(n["VITEMNM"])
            n = vById.get(n.get("IPARENTID"))
        return " › ".join(reversed(a))

    dToday = today_wib()
    dEvent = date.fromisoformat(vGoal["VEVENTDT"]) if vGoal.get("VEVENTDT") else None
    vUsers = {p["UserId"]: p["Name"] for p in aPeople}
    aOut = []
    for a in pDb[sCOL_A].find({"IGOALID": pGoalId}).sort([("DTARGET", 1), ("IAGENDAID", 1)]):
        dT = date.fromisoformat(a["DTARGET"])
        iItem = a.get("IGITEMID")
        if iItem is not None and iItem not in vPath:
            vPath[iItem] = path(iItem) if iItem in vById else None
        aHist = a.get("AHIST") or []
        aOut.append({
            "Kind": "AGENDA", "Key": f"a{a['IAGENDAID']}", "AgendaId": a["IAGENDAID"], "Title": a["VTITLE"], "Target": a["DTARGET"], "Start": a.get("DSTART"),
            "Pic": a.get("VPIC"), "PicName": vName.get(a.get("VPIC")) if a.get("VPIC") else None,
            "ItemId": iItem if iItem in vById else None, "ItemPath": vPath.get(iItem),
            "Note": a.get("VNOTE"), "Status": a["VSTATUS"], "DoneDate": a.get("DDONE"),
            "Late": a["VSTATUS"] != "DONE" and dT < dToday,
            "DaysLeft": (dT - dToday).days,
            "HMinus": (dEvent - dT).days if dEvent else None,
            "Moves": sum(1 for h in aHist if h["To"] > h["From"]),
            "Hist": [{"From": h["From"], "To": h["To"], "Reason": h.get("Reason"), "By": vUsers.get(h.get("By"))}
                     for h in aHist],
        })
    aOut += pay_rows(pDb, pUser, pGoalId, vGoal, dEvent, vName)
    aOut.sort(key=lambda x: (x["Target"], 0 if x["Kind"] == "AGENDA" else 1))
    return {"GoalId": pGoalId, "Name": vGoal["VGOALNM"], "EventDate": vGoal.get("VEVENTDT"),
            "Today": dToday.isoformat(), "People": [{"Key": f"u{p['UserId']}", "Name": p["Name"],
                                                     "IsMe": p["UserId"] == pUser["IUSERID"]} for p in aPeople],
            "CanEdit": vGoal["VSCOPE"] == "JOINT" or vGoal["IOWNERID"] == pUser["IUSERID"],
            "Items": aOut}


def pay_rows(pDb, pUser: dict, pGoalId: int, vGoal: dict, dEvent, vName: dict) -> list[dict]:
    """Termin jadwal bayar item -> baris 'Bayar' di Persiapan (hanya dibaca; diubah dari item)."""
    v = gi.tree(pDb, pUser, pGoalId)
    aPeople = [str(p["UserId"]) for p in v["People"]]
    aOut = []

    def walk(aList, aAnc):
        for n in aList:
            if n["Children"]:
                walk(n["Children"], [*aAnc, n["Name"]])
                continue
            for t in n.get("Terms") or []:
                vEff = n.get("SplitEff") or {}
                aFull = [k for k in aPeople if int(vEff.get(k, 0)) >= 100]
                sPic = f"u{aFull[0]}" if aFull else ("BOTH" if len(aPeople) > 1 else (f"u{aPeople[0]}" if aPeople else None))
                aOut.append({
                    "Kind": "PAY", "Key": f"p{n['ItemId']}-{t['No']}", "AgendaId": None,
                    "Title": f"{t['Name']} · {n['Name']}", "Target": t["Due"], "Start": None,
                    "Pic": sPic, "PicName": vName.get(sPic) if sPic else None,
                    "ItemId": n["ItemId"], "ItemPath": " › ".join([*aAnc, n["Name"]]), "Note": None,
                    "Status": "DONE" if t["Status"] == "Paid" else "OPEN", "DoneDate": None,
                    "Late": t["Late"], "DaysLeft": t["DaysLeft"],
                    "HMinus": (dEvent - date.fromisoformat(t["Due"])).days if dEvent else None,
                    "Moves": 0, "Hist": [], "TermNo": t["No"], "TermCount": len(n["Terms"]),
                    "Amount": t["Amount"], "Paid": t["Paid"], "Remaining": t["Remaining"], "PayStatus": t["Status"],
                })
    walk(v["Items"], [])
    return aOut


# =========================
# IMPORT / EXPORT
# =========================
aFIELDS = ("title", "target", "start", "pic", "status", "done", "item", "note")


def _status(v) -> bool | None:
    s = str(v or "").strip().lower()
    if not s:
        return None
    if s in ("true", "1", "ya", "yes", "y", "v", "x", "✓", "✔") or re.search(r"(selesai|sudah|done|lunas|beres)", s):
        return True
    if s in ("false", "0", "tidak", "no", "n", "-") or re.search(r"(belum|rencana|proses|plan|open|todo|to do)", s):
        return False
    raise ValueError(s)


def _key(s) -> str:
    return " ".join(str(s or "").lower().split())


def _plan(pDb, pUser: dict, pGoalId: int, pRows: list) -> list[dict]:
    vGoal = _goal_ev(pDb, pUser, pGoalId)
    aPeople = _people(pDb, pUser, vGoal)
    vOld = {_key(a["VTITLE"]): a for a in pDb[sCOL_A].find({"IGOALID": pGoalId})}
    vPathIds = {}
    aNodes = list(pDb[gi.sCOL_I].find({"IGOALID": pGoalId}, {"IITEMID": 1, "IPARENTID": 1, "VITEMNM": 1}))
    vById = {n["IITEMID"]: n for n in aNodes}
    for n in aNodes:
        a, x = [], n
        while x:
            a.append(_key(x["VITEMNM"]))
            x = vById.get(x.get("IPARENTID"))
        vPathIds[" › ".join(reversed(a))] = n["IITEMID"]
        vPathIds.setdefault(_key(n["VITEMNM"]), n["IITEMID"])  # nama saja (kalau unik pertama)
    vSeen, aOut = {}, []
    for i, r in enumerate(pRows[:1000]):
        r = r if isinstance(r, dict) else {}
        nRow = int(r.get("_row") or i + 2)
        vRow = {"Row": nRow, "Title": " ".join(str(r.get("title") or "").split())[:120] or None}
        if not vRow["Title"]:
            aOut.append(dict(vRow, Result="SKIP", Why="noTitle"))
            continue
        sK = _key(vRow["Title"])
        if sK in vSeen:
            aOut.append(dict(vRow, Result="SKIP", Why="dupInFile", First=vSeen[sK]))
            continue
        vSeen[sK] = nRow
        aBad, vF = [], {}
        for sF in ("target", "start", "done"):
            try:
                d = parse_date(r.get(sF))
                vF[sF] = d.isoformat() if d else None
            except ValueError:
                aBad.append(sF)
        try:
            vF["status"] = _status(r.get("status"))
        except ValueError:
            aBad.append("status")
        if vF.get("done") and vF.get("status") is None:
            vF["status"] = True
        sNote = " ".join(str(r.get("note") or "").split()) or None
        if r.get("pic") not in (None, ""):
            sPic, bRest = pic_from_text(r.get("pic"), aPeople)
            vF["pic"] = sPic
            if bRest:  # 'Asep (Rek #1)': teks aslinya disimpan di catatan supaya tidak hilang
                sTxt = str(r.get("pic")).strip()
                sNote = f"{sTxt} · {sNote}" if sNote and sTxt not in sNote else (sNote or sTxt)
        if sNote:
            vF["note"] = sNote[:300]
        if r.get("item") not in (None, ""):
            iItem = vPathIds.get(" › ".join(_key(x) for x in re.split(r"\s*(?:›|>)\s*", str(r["item"]))))
            if iItem is None:
                aBad.append("item")
            vF["item"] = iItem
        vO = vOld.get(sK)
        if not vO and not vF.get("target") and "target" not in aBad:
            aOut.append(dict(vRow, Result="ERROR", Why="noTarget"))
            continue
        if vF.get("start") and (vF.get("target") or (vO or {}).get("DTARGET")) and \
                vF["start"] > (vF.get("target") or vO["DTARGET"]):
            aBad.append("start")
        if aBad:
            aOut.append(dict(vRow, Result="ERROR", Why="badValue", Cols=aBad))
            continue
        vRow.update(Target=vF.get("target"), Start=vF.get("start"), Pic=vF.get("pic"), Note=vF.get("note"),
                    Done=vF.get("status"), _f=vF)
        if not vO:
            vRow["Result"] = "NEW"
            aOut.append(vRow)
            continue
        aChg = []
        for sF, sCol in (("target", "DTARGET"), ("start", "DSTART"), ("pic", "VPIC"), ("note", "VNOTE"),
                         ("item", "IGITEMID")):
            if sF in vF and vF[sF] is not None and vF[sF] != vO.get(sCol):
                aChg.append({"Field": sF, "From": vO.get(sCol), "To": vF[sF]})
        if vF.get("status") is not None and vF["status"] != (vO["VSTATUS"] == "DONE"):
            aChg.append({"Field": "status", "From": vO["VSTATUS"], "To": "DONE" if vF["status"] else "OPEN"})
        vRow.update(Result="UPDATE" if aChg else "SAME", Changes=aChg, AgendaId=vO["IAGENDAID"])
        aOut.append(vRow)
    return aOut


def _count(aRows: list) -> dict:
    vC = {}
    for r in aRows:
        vC[r["Result"]] = vC.get(r["Result"], 0) + 1
    return vC


def preview(pDb, pUser: dict, pGoalId: int, pRows: list) -> dict:
    aRows = _plan(pDb, pUser, pGoalId, pRows)
    return {"Rows": [{k: v for k, v in r.items() if k != "_f"} for r in aRows], "Count": _count(aRows)}


def apply(pDb, pUser: dict, pGoalId: int, pRows: list) -> dict:
    aRows = _plan(pDb, pUser, pGoalId, pRows)
    nNew = nUpd = 0
    aFail = []
    for r in aRows:
        if r["Result"] not in ("NEW", "UPDATE"):
            continue
        vF = r["_f"]
        try:
            if r["Result"] == "NEW":
                vIn = {"title": r["Title"], "target": vF.get("target"), "start": vF.get("start"),
                       "pic": vF.get("pic"), "note": vF.get("note"), "itemId": vF.get("item"),
                       "done": bool(vF.get("status")), "doneDate": vF.get("done")}
                create(pDb, pUser, pGoalId, vIn)
                nNew += 1
            else:
                vO = pDb[sCOL_A].find_one({"IAGENDAID": r["AgendaId"]})
                vIn = {"title": vO["VTITLE"], "target": vF.get("target") or vO["DTARGET"],
                       "start": vF["start"] if vF.get("start") else vO.get("DSTART"),
                       "pic": vF["pic"] if vF.get("pic") else vO.get("VPIC"),
                       "note": vF["note"] if vF.get("note") else vO.get("VNOTE"),
                       "itemId": vF["item"] if vF.get("item") else vO.get("IGITEMID"),
                       "reason": "Import Excel"}
                update(pDb, pUser, r["AgendaId"], vIn, "GOAL_AGENDA_IMPORTED")
                if vF.get("status") is not None and vF["status"] != (vO["VSTATUS"] == "DONE"):
                    set_done(pDb, pUser, r["AgendaId"], vF["status"], vF.get("done"))
                nUpd += 1
        except TxnError as e:
            aFail.append({"Row": r["Row"], "Message": e.sMessage})
    return {"New": nNew, "Updated": nUpd, "Failed": aFail}


def export(pDb, pUser: dict, pGoalId: int) -> tuple[bytes, str]:
    import xlsxwriter  # noqa: PLC0415

    v = list_agenda(pDb, pUser, pGoalId)
    v["Items"] = [a for a in v["Items"] if a["Kind"] == "AGENDA"]  # baris Bayar berasal dari item, tidak diekspor
    vPic = {p["Key"]: p["Name"] for p in v["People"]}
    vPic["BOTH"] = "Berdua"
    aCols = ["Agenda", "Target tanggal", "Tanggal mulai", "PIC", "Status", "Tanggal selesai", "Item anggaran",
             "Catatan", "H-", "Diundur"]
    bio = io.BytesIO()
    wb = xlsxwriter.Workbook(bio, {"in_memory": True, "strings_to_formulas": False})  # cegah injeksi rumus Excel
    fH = wb.add_format({"bold": True, "bg_color": "#E7F3EE", "font_color": "#065F46", "border": 1, "border_color": "#CBD5E1"})
    fHc = wb.add_format({"bold": True, "bg_color": "#F1F5F9", "font_color": "#64748B", "border": 1, "border_color": "#CBD5E1"})
    fD = wb.add_format({"num_format": "dd mmm yyyy"})
    ws = wb.add_worksheet("Persiapan")
    for i, s in enumerate(aCols):
        ws.write(0, i, s, fHc if i >= 8 else fH)
    for j, a in enumerate(v["Items"], start=1):
        ws.write(j, 0, a["Title"])
        for i, k in ((1, "Target"), (2, "Start"), (5, "DoneDate")):
            if a.get(k):
                ws.write_datetime(j, i, datetime.fromisoformat(a[k]), fD)
        if a.get("Pic"):
            ws.write(j, 3, vPic.get(a["Pic"], ""))
        ws.write(j, 4, "Selesai" if a["Status"] == "DONE" else "Belum")
        if a.get("ItemPath"):
            ws.write(j, 6, a["ItemPath"])
        if a.get("Note"):
            ws.write(j, 7, a["Note"])
        if a.get("HMinus") is not None:
            ws.write(j, 8, f"H-{a['HMinus']}" if a["HMinus"] >= 0 else f"H+{-a['HMinus']}")
        if a.get("Moves"):
            ws.write_number(j, 9, a["Moves"])
    ws.freeze_panes(1, 1)
    for i, w in enumerate([52, 14, 14, 16, 10, 14, 36, 36, 8, 9]):
        ws.set_column(i, i, w)
    ws.autofilter(0, 0, max(1, len(v["Items"])), len(aCols) - 1)
    wp = wb.add_worksheet("Petunjuk")
    for i, s in enumerate([
        f"Persiapan goal: {v['Name']} · Hari-H {v['EventDate'] or '-'}",
        "1 baris = 1 agenda. Dicocokkan lewat nama agenda: yang sama diperbarui, yang baru ditambahkan. Tidak ada yang dihapus.",
        "Tanggal boleh 15 Jan 2027 / 15/01/2027 / 2027-01-15. Status: Belum / Selesai.",
        "PIC: " + " / ".join([*[p["Name"] for p in v["People"]], "Berdua"]) + ". Teks lain (mis. 'Asep (Rek #1)') ikut disimpan di catatan.",
        "Item anggaran: tulis jalurnya, mis. 'Mahar › Seperangkat alat salat & Al-Qur'an › Tunjuk Al-Qur'an'.",
        "Target yang dimundurkan lewat import tercatat di riwayat dengan alasan 'Import Excel'.",
        "Kolom abu-abu (H-, Diundur) hasil hitungan: diabaikan saat diimpor ulang.",
    ]):
        wp.write(i, 0, s)
    wp.set_column(0, 0, 120)
    wb.close()
    sSafe = re.sub(r"[^A-Za-z0-9]+", "-", v["Name"]).strip("-")[:40] or "goal"
    return bio.getvalue(), f"persiapan-{sSafe}.xlsx"
