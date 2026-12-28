# =========================
# GOAL AGENDA - impor (pratinjau & terapkan) dan ekspor agenda Persiapan ke Excel
# Dipecah dari goal_agenda.py (< 350 baris per file)
# =========================
import io
import re
from datetime import datetime
from services.goal import goal_items as gi
from services.transaction.txn_common import TxnError
from services.goal.goal_agenda import _goal_ev, _people, create, list_agenda, parse_date, pic_from_text, sCOL_A, set_done, update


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
