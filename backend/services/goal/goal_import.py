# =========================
# IMPORT / EXPORT EXCEL ANGGARAN GOAL (pos -> kelompok -> item)
# - inspect(): baca .xlsx (base64) -> tiap sheet: tebakan baris judul + isi tabel (teks / angka), maks 1.000 baris
# - preview(): baris yang sudah dicocokkan kolomnya -> hasil per baris: NEW / UPDATE / SAME / ERROR / SKIP
# - apply(): simpan baris NEW & UPDATE lewat goal_items.create / update (aturan sama persis dengan form)
# - export(): sheet "Item" (kolom = tampilan Tabel) + "Petunjuk"; bisa diimpor ulang
# Aturan: dicocokkan lewat Pos > Kelompok > Item (huruf besar/kecil & spasi diabaikan). Tidak ada yang dihapus.
# Pembayaran tidak diimpor. Kelompok tanpa item di file = item langsung di pos.
# =========================
import re
from decimal import Decimal, InvalidOperation

from core.audit import write_audit
from core.money import to_dec
from services.goal import goal_items as gi
from services.transaction.txn_common import TxnError

nMAX_ROWS = 1000
nMAX_BYTES = 3 * 1024 * 1024
aFIELDS = ("pos", "group", "jenis", "item", "budget", "estimate", "deal", "status", "split", "link", "note")


# ---------- nilai sel ----------
def money(v) -> Decimal | None:
    """'Rp 1.250.000', '1250000', 1250000, '1,5 jt', '750 rb', '1.2jt' -> Decimal. Kosong -> None."""
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return Decimal(str(v)).quantize(Decimal("1")) if v >= 0 else None
    s = str(v).strip().lower().replace("rp", "").replace(" ", "")
    nMul = 1
    if m := re.search(r"(jt|juta)$", s):
        nMul, s = 1_000_000, s[: m.start()]
    elif m := re.search(r"(rb|ribu|k)$", s):
        nMul, s = 1_000, s[: m.start()]
    if nMul > 1:
        s = s.replace(",", ".")
        if s.count(".") > 1:
            s = s.replace(".", "")
    else:
        # 1.250.000 / 1,250,000 / 1.250.000,50 -> angka bulat rupiah
        s = re.sub(r"[.,](\d{1,2})$", "", s) if re.search(r"[.,]\d{3}", s) else s
        s = s.replace(".", "").replace(",", "")
    try:
        d = Decimal(s) * nMul
    except InvalidOperation:
        raise ValueError(str(v)) from None
    if d < 0:
        raise ValueError(str(v))
    return d.quantize(Decimal("1"))


def status(v) -> str | None:
    if v is None or v == "":
        return None
    s = str(v).strip().lower()
    if s in ("true", "ya", "yes", "y", "1", "selesai", "done", "lunas", "sudah", "sudah dibeli", "dibeli", "paid"):
        return "DONE"
    if s in ("batal", "cancel", "cancelled", "canceled", "dibatalkan"):
        return "CANCELLED"
    if s in ("false", "tidak", "no", "n", "0", "belum", "rencana", "plan", "planned", "dp", "proses", "sebagian"):
        return "PLAN"
    raise ValueError(str(v))


def _key(s) -> str:
    return " ".join(str(s or "").split()).lower()


def _clean_name(s) -> str:
    return " ".join(str(s or "").split())[:80]


# ---------- pratinjau ----------
def _index(pDb, pUser, pGoalId: int) -> tuple[dict, dict, dict]:
    vGoal = gi._goal(pDb, pUser, pGoalId, True)  # noqa: SLF001 (hak akses sama dengan form)
    aAll = list(pDb[gi.sCOL_I].find({"IGOALID": pGoalId}))
    vById = {n["IITEMID"]: n for n in aAll}
    vPath = {}
    for n in aAll:
        aP, x = [], n
        while x:
            aP.insert(0, _key(x["VITEMNM"]))
            x = vById.get(x.get("IPARENTID"))
        vPath[tuple(aP)] = n
    return vGoal, vById, vPath


def split_pct(v, pNames: tuple[str, str] = ("", "")) -> int | None:
    """Persen untuk orang pertama (pengguna yang mengimpor). Diterima: 70, '70%', '0.7', '70/30', '70:30',
    nama sendiri / pasangan (= 100 / 0), 'berdua' / 'bersama' / 'ikut goal' (= ikut goal -> None)."""
    s = str(v).strip().lower().replace(" ", "")
    if s in ("berdua", "bersama", "ikutgoal", "ikutpos", "default", "-"):
        return None
    for i, sName in enumerate(pNames):
        sFull = (sName or "").lower().replace(".", "")
        aTok = [x for x in sFull.split() if len(x) >= 3]
        if s and (s in aTok or s == sFull.replace(" ", "")):
            return 100 if i == 0 else 0
    # 70/30, 70:30, juga "60,30" (teks) -> dua angka yang harus berjumlah 100
    if m := re.fullmatch(r"(\d{1,3})%?[/:;,](\d{1,3})%?", s):
        a, b = int(m.group(1)), int(m.group(2))
        if a + b != 100:
            raise ValueError(v)
        return a
    f = float(s.replace("%", ""))
    if 0 < f < 1 and (f * 100).is_integer():  # 0.7 -> 70%
        f = f * 100
    # 60,3 / 60.3 (Excel berbahasa Indonesia membaca "60,30" sebagai angka desimal) -> bukan persen bulat: tolak
    if not f.is_integer():
        raise ValueError(v)
    n = int(f)
    if not 0 <= n <= 100:
        raise ValueError(v)
    return n


def _row_fields(r: dict, pPeople: list, pNames: tuple[str, str] = ("", "")) -> dict:
    """Ubah satu baris hasil pencocokan kolom jadi nilai bersih. ValueError -> error per kolom."""
    vErr, v = {}, {}
    for k in ("budget", "estimate", "deal"):
        try:
            v[k] = money(r.get(k))
        except ValueError:
            vErr[k] = r.get(k)
    try:
        v["status"] = status(r.get("status"))
    except ValueError:
        vErr["status"] = r.get("status")
    v["split"] = None
    if r.get("split") not in (None, "") and len(pPeople) > 1:
        try:
            n = split_pct(r["split"], pNames)
            if n is not None:
                if r.get("_splitPartner"):  # judul kolom menyebut nama pasangan: persennya milik pasangan
                    n = 100 - n
                v["split"] = {str(pPeople[0]): n, str(pPeople[1]): 100 - n}
        except ValueError:
            vErr["split"] = r.get("split")
    aLinks = []
    for s in re.split(r"[\s,;\n]+", " ".join(str(x) for x in (r.get("link") or []) if x)):
        if re.match(r"^https?://", s, re.I) and s not in aLinks:
            aLinks.append(s[:500])
    v["links"] = aLinks[:5]
    v["note"] = (str(r.get("note")).strip()[:300] or None) if r.get("note") not in (None, "") else None
    v["jenis"] = _clean_name(r.get("jenis"))[:40] or None
    return v, vErr


def _plan(pDb, pUser, pGoalId: int, pRows: list, pDefaultPos: str | None) -> tuple[dict, list]:
    vGoal, vById, vPath = _index(pDb, pUser, pGoalId)
    # kolom "Ditanggung %" = persen untuk saya (pengguna yang mengimpor); sisanya pasangan
    vPartner = gi.partner_of(pDb, pUser)
    aPeople = [pUser["IUSERID"]] + ([vPartner["IUSERID"]] if vGoal["VSCOPE"] == "JOINT" and vPartner else [])
    aNames = (pUser.get("VDISPNAME") or pUser.get("VUSERNAME") or "",
              (vPartner or {}).get("VDISPNAME") or (vPartner or {}).get("VUSERNAME") or "")
    vSeen, aOut = {}, []
    for i, r in enumerate(pRows[:nMAX_ROWS]):
        sPos = _clean_name(r.get("pos")) or _clean_name(pDefaultPos)
        sGrp = _clean_name(r.get("group"))
        sItem = _clean_name(r.get("item"))
        # kolom item berisi URL saja: jadikan link, nama item diambil dari kelompok
        if re.match(r"^https?://", sItem, re.I):
            r = dict(r, link=[sItem, *(r.get("link") or [])])
            sItem = ""
        if sGrp and not sItem:  # kelompok tanpa item = item langsung di pos
            sItem, sGrp = sGrp, ""
        vRow = {"Row": r.get("_row", i + 1), "Pos": sPos, "Group": sGrp, "Item": sItem}
        if not sPos and not sItem:
            vRow.update(Result="SKIP", Why="emptyRow")
            aOut.append(vRow)
            continue
        if not sPos:
            vRow.update(Result="ERROR", Why="noPos")
            aOut.append(vRow)
            continue
        if any(re.match(r"^(total|jumlah|subtotal|grand total)\b", x, re.I) for x in (sPos, sGrp, sItem) if x):
            vRow.update(Result="SKIP", Why="totalRow")
            aOut.append(vRow)
            continue
        v, vErr = _row_fields(r, aPeople, aNames)
        vRow.update(Budget=v["budget"], Estimate=v["estimate"], Deal=v["deal"], Status=v["status"], Split=v["split"],
                    Jenis=v["jenis"], Links=v["links"], Note=v["note"])
        if vErr:
            vRow.update(Result="ERROR", Why="badValue", Cols=list(vErr))
            aOut.append(vRow)
            continue
        aPath = [x for x in (sPos, sGrp, sItem) if x]
        tKey = tuple(_key(x) for x in aPath)
        if tKey in vSeen:
            vRow.update(Result="SKIP", Why="dupInFile", First=vSeen[tKey])
            aOut.append(vRow)
            continue
        vSeen[tKey] = vRow["Row"]
        vOld = vPath.get(tKey)
        # nama sudah dipakai jenis lain di tempat yang sama (mis. kelompok vs item)
        if vOld and len(aPath) == 3 and vOld["VKIND"] != "ITEM":
            vRow.update(Result="ERROR", Why="kindClash")
            aOut.append(vRow)
            continue
        for j in range(1, len(aPath)):
            vMid = vPath.get(tKey[:j])
            if vMid and vMid["VKIND"] == "ITEM":
                vRow.update(Result="ERROR", Why="parentIsItem", Parent=vMid["VITEMNM"])
                break
        if vRow.get("Result"):
            aOut.append(vRow)
            continue
        bLeaf = len(aPath) >= 2 or not vOld or not any(n.get("IPARENTID") == vOld["IITEMID"] for n in vById.values())
        dBudget = v["budget"] if v["budget"] is not None else (to_dec(vOld.get("MBUDGET")) if vOld else None)
        if len(aPath) >= 2 and (dBudget is None or dBudget <= 0) and (v["status"] or (vOld or {}).get("VSTATUS")) != "CANCELLED":
            vRow.update(Result="ERROR", Why="noBudget")
            aOut.append(vRow)
            continue
        sStat = v["status"] or ((vOld or {}).get("VSTATUS"))
        dDeal = v["deal"] if v["deal"] is not None else (to_dec(vOld["MDEAL"]) if vOld and vOld.get("MDEAL") is not None else None)
        if bLeaf and sStat == "DONE" and dDeal is None and not (vOld and gi._paid_item(pDb, vOld["IITEMID"]) > 0):  # noqa: SLF001
            vRow.update(Result="ERROR", Why="doneNoDeal")
            aOut.append(vRow)
            continue
        if not vOld:
            vRow.update(Result="NEW", Missing=[aPath[k] for k in range(len(aPath) - 1) if tuple(tKey[: k + 1]) not in vPath])
            aOut.append(vRow)
            continue
        aChg = []
        def chg(sField, vNew, vCur):  # noqa: E306
            if vNew is None:
                return
            bSame = (vCur is not None and Decimal(vNew) == Decimal(vCur)) if isinstance(vNew, Decimal) \
                else _key(vNew) == _key(vCur)
            if not bSame:
                aChg.append({"Field": sField, "From": vCur, "To": vNew})
        num = lambda x: to_dec(x) if x is not None else None  # noqa: E731
        chg("budget", v["budget"], num(vOld.get("MBUDGET")))
        chg("estimate", v["estimate"], num(vOld.get("MESTIMATE")))
        chg("deal", v["deal"], num(vOld.get("MDEAL")))
        chg("status", v["status"], vOld.get("VSTATUS"))
        # jenis boleh milik kelompoknya (diwarisi), jadi bandingkan dengan jenis yang berlaku
        vParent = vById.get(vOld.get("IPARENTID")) or {}
        chg("jenis", v["jenis"], vOld.get("VJENIS") or (vParent.get("VJENIS") if vParent.get("VKIND") == "GROUP" else None))
        chg("note", v["note"], vOld.get("VNOTE"))
        if v["split"] is not None and v["split"] != vOld.get("VSPLIT"):
            aChg.append({"Field": "split", "From": vOld.get("VSPLIT"), "To": v["split"]})
        aNewLinks = [s for s in v["links"] if s not in (vOld.get("ALINKS") or [])]
        if aNewLinks:
            aChg.append({"Field": "links", "From": len(vOld.get("ALINKS") or []), "To": len(vOld.get("ALINKS") or []) + len(aNewLinks)})
        vRow.update(Result="UPDATE" if aChg else "SAME", Changes=aChg, ItemId=vOld["IITEMID"])
        aOut.append(vRow)
    return {"Goal": vGoal, "Path": vPath, "ById": vById}, aOut


def _jsonable(v):
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, list):
        return [_jsonable(x) for x in v]
    if isinstance(v, dict):
        return {k: _jsonable(x) for k, x in v.items()}
    return v


def preview(pDb, pUser: dict, pGoalId: int, pRows: list, pDefaultPos: str | None) -> dict:
    if not isinstance(pRows, list) or not pRows:
        raise TxnError(422, "No rows to import")
    _, aOut = _plan(pDb, pUser, pGoalId, pRows, pDefaultPos)
    vCount = {}
    for r in aOut:
        vCount[r["Result"]] = vCount.get(r["Result"], 0) + 1
    return {"Rows": _jsonable(aOut), "Count": vCount}


def apply(pDb, pUser: dict, pGoalId: int, pRows: list, pDefaultPos: str | None) -> dict:
    vCtx, aPlan = _plan(pDb, pUser, pGoalId, pRows, pDefaultPos)
    vPath = vCtx["Path"]
    nNew = nUpd = 0
    aFail = []

    def ensure(aNames: list, sKind: str, iParent):
        t = tuple(_key(x) for x in aNames)
        if t in vPath:
            return vPath[t]["IITEMID"]
        iId = gi.create(pDb, pUser, pGoalId, {"kind": sKind, "parentId": iParent, "name": aNames[-1], "budget": "0"})["ItemId"]
        vPath[t] = pDb[gi.sCOL_I].find_one({"IITEMID": iId})
        return iId

    for r in aPlan:
        if r["Result"] not in ("NEW", "UPDATE"):
            continue
        try:
            aPath = [x for x in (r["Pos"], r["Group"], r["Item"]) if x]
            vBody = {"budget": r.get("Budget"), "estimate": r.get("Estimate"), "deal": r.get("Deal"), "jenis": r.get("Jenis"),
                     "note": r.get("Note"), "status": r.get("Status"), "split": r.get("Split")}
            if r["Result"] == "NEW":
                iPos = ensure(aPath[:1], "POS", None) if len(aPath) > 1 else None
                iParent = ensure(aPath[:2], "GROUP", iPos) if len(aPath) == 3 else iPos
                sKind = "POS" if len(aPath) == 1 else "ITEM"
                if len(aPath) == 3 and r.get("Jenis"):  # jenis milik kelompok kalau ada kelompok
                    vG = vPath[tuple(_key(x) for x in aPath[:2])]
                    if not vG.get("VJENIS"):
                        pDb[gi.sCOL_I].update_one({"IITEMID": vG["IITEMID"]}, {"$set": {"VJENIS": r["Jenis"]}})
                        vG["VJENIS"] = r["Jenis"]
                    vBody["jenis"] = None if vG.get("VJENIS") == r["Jenis"] else r["Jenis"]
                vBody.update(kind=sKind, parentId=iParent, name=aPath[-1], links=r.get("Links") or [])
                vBody = {k: (str(x) if isinstance(x, Decimal) else x) for k, x in vBody.items() if x is not None or k == "parentId"}
                vBody.setdefault("budget", "0")
                iId = gi.create(pDb, pUser, pGoalId, vBody)["ItemId"]
                vPath[tuple(_key(x) for x in aPath)] = pDb[gi.sCOL_I].find_one({"IITEMID": iId})
                nNew += 1
            else:
                vOld = pDb[gi.sCOL_I].find_one({"IITEMID": r["ItemId"]})
                vIn = {"kind": vOld["VKIND"], "name": vOld["VITEMNM"],
                       "budget": str(r["Budget"]) if r.get("Budget") is not None else str(to_dec(vOld.get("MBUDGET"))),
                       "estimate": str(r["Estimate"]) if r.get("Estimate") is not None else vOld.get("MESTIMATE") and str(to_dec(vOld["MESTIMATE"])),
                       "deal": str(r["Deal"]) if r.get("Deal") is not None else vOld.get("MDEAL") and str(to_dec(vOld["MDEAL"])),
                       "jenis": r.get("Jenis") or vOld.get("VJENIS"), "note": r.get("Note") or vOld.get("VNOTE"),
                       "status": r.get("Status") or vOld.get("VSTATUS"),
                       "split": r.get("Split") if r.get("Split") is not None else vOld.get("VSPLIT"),
                       "links": (list(vOld.get("ALINKS") or []) + [s for s in (r.get("Links") or []) if s not in (vOld.get("ALINKS") or [])])[:5]}
                gi.update(pDb, pUser, r["ItemId"], vIn)
                nUpd += 1
        except TxnError as e:
            aFail.append({"Row": r["Row"], "Message": e.sMessage})
    write_audit(pDb, pUser["IUSERID"], "GOAL_ITEMS_IMPORTED", "GOAL", pGoalId,
                {"New": nNew, "Updated": nUpd, "Failed": len(aFail)})
    return {"New": nNew, "Updated": nUpd, "Failed": aFail}


# dipindah ke goal_export.py (file dipecah < 350 baris); diimpor balik agar pemanggil lama tetap jalan
from services.goal.goal_export import _setoran_sheet, export  # noqa: E402,F401


# dipindah ke goal_import_read.py (file dipecah < 350 baris); diimpor balik agar pemanggil lama tetap jalan
from services.goal.goal_import_read import _cell, _header_score, inspect  # noqa: E402,F401
