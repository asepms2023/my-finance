# =========================
# GOAL BER-POS (Des 2026): Pos -> (Kelompok) -> Item, untuk goal seperti pernikahan, renovasi, liburan
# Koleksi MYFFAFIN_MSTGOALITEMS:
#   IITEMID, IGOALID, IPARENTID (None = pos), VKIND POS | GROUP | ITEM, VITEMNM, VJENIS (label bebas, mis. Ibadah),
#   MBUDGET (anggaran; untuk node tanpa anak), MESTIMATE (harga yang ditemukan), MDEAL (harga beli / deal),
#   ALINKS [url], VNOTE, VSTATUS PLAN | DONE | CANCELLED, VSPLIT {str(IUSERID): persen} atau None (ikut induk / goal),
#   ISORT, DCREATED, DUPDATED, IUPDBY
# Angka per node (dihitung, tidak disimpan):
#   Anggaran  = MBUDGET (daun); induk = anggaran induk sendiri bila diisi (amplop), minimal jumlah anak.
#               Selisih amplop - jumlah anak = "belum dirinci" (ikut sisa bayar; induk belum lunas selama masih ada)
#   Dibayar   = transaksi expense (IGITEMID) + split bill (IGITEMID, nilai total) yang tertaut, aktif
#   Aktual    = MDEAL, atau Dibayar bila sudah DONE (daun); jumlah aktual anak (induk)
#   Selisih   = anggaran node yang sudah punya aktual - aktual  (positif = hemat)
#   Sisa bayar= (aktual, atau anggaran bila belum ada aktual) - dibayar
# Target goal untuk hitung tabungan = total anggaran bila goal punya pos (MTARGET tetap = target awal).
# Menautkan transaksi lama hanya menambah IGITEMID/IGOALID: nominal, cap, dan periode tertutup tidak berubah.
# =========================
import re
from datetime import date
from decimal import Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.reqcache import cached
from core.sequence import next_seq
from core.timeutil import now_utc, today_wib, wib_date
from services.goal.goal_service import assert_can_edit, sCOL_G, sCOL_X, share_of
from services.transaction.txn_common import TxnError, partner_of

sCOL_I = "MYFFAFIN_MSTGOALITEMS"
sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_S = "MYFFAFIN_TXNSPLITS"
aKINDS = ("POS", "GROUP", "ITEM")
reURL = re.compile(r"^https?://[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{2,5})?([/?#][^\s<>\"']{0,280})?$", re.I)


# =========================
# VALIDASI
# =========================
def _money(pVal, sLabel: str, bAllowNone: bool = True):
    if pVal in (None, ""):
        if bAllowNone:
            return None
        pVal = 0
    try:
        d = parse_amount(pVal, sLabel)
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if d < 0:
        raise TxnError(422, f"{sLabel} cannot be negative")
    return d


def _links(pLinks) -> list[str]:
    aOut = []
    for s in (pLinks or [])[:5]:
        s = str(s or "").strip()
        if not s:
            continue
        if re.match(r"^[a-z][a-z0-9+.-]*:(?!\d)", s, re.I) and not s.lower().startswith(("http://", "https://")):
            raise TxnError(422, "Only web links (https://...) are allowed")
        if not s.lower().startswith(("http://", "https://")):
            s = "https://" + s
        if not reURL.match(s):
            raise TxnError(422, "A link is not valid. Paste the full address, e.g. https://shopee.co.id/...")
        aOut.append(s)
    return aOut


def _split(pDb, pGoal: dict, pUser: dict, pSplit):
    """None = ikut induk / goal. Selain itu {IUSERID: persen}; harus total 100 dan hanya untuk goal bersama."""
    if pSplit in (None, "", {}):
        return None
    if pGoal["VSCOPE"] != "JOINT":
        return None
    vPartner = partner_of(pDb, pUser)
    aIds = {str(pUser["IUSERID"])} | ({str(vPartner["IUSERID"])} if vPartner else set())
    vOut = {}
    for k, v in dict(pSplit).items():
        if str(k) not in aIds:
            raise TxnError(422, "Split can only be between the two of you")
        try:
            n = int(v)
        except (TypeError, ValueError):
            raise TxnError(422, "Split must be a whole percent") from None
        if not 0 <= n <= 100:
            raise TxnError(422, "Split must be between 0 and 100%")
        vOut[str(k)] = n
    if sum(vOut.values()) != 100:
        raise TxnError(422, "Split must add up to 100%")
    return vOut


def _goal(pDb, pUser: dict, pGoalId: int, pDetail: bool = False) -> dict:
    vGoal = assert_can_edit(pDb[sCOL_G].find_one({"IGOALID": pGoalId}), pUser)
    if vGoal["VSTATUS"] == "CANCELLED":
        raise TxnError(409, "This goal is cancelled. Reactivate it first.")
    if pDetail and vGoal.get("IREPEATM"):
        # goal berulang: status item tidak di-reset tiap siklus, jadi rincian pos/item membuat progres salah
        raise TxnError(409, "A repeating goal has no cost items. Use deposit and withdraw only.")
    return vGoal


def _node(pDb, pUser: dict, pItemId: int) -> tuple[dict, dict]:
    vN = pDb[sCOL_I].find_one({"IITEMID": pItemId})
    if not vN:
        raise TxnError(404, "Item not found")
    return vN, _goal(pDb, pUser, vN["IGOALID"])


def _clean(pDb, pUser: dict, pGoal: dict, pIn: dict, pOld: dict | None = None) -> dict:
    sName = " ".join(str(pIn.get("name") or "").split())
    if not 1 <= len(sName) <= 80:
        raise TxnError(422, "Name must be 1-80 characters")
    sStatus = str(pIn.get("status") or (pOld or {}).get("VSTATUS") or "PLAN").upper()
    if sStatus not in ("PLAN", "DONE", "CANCELLED"):
        raise TxnError(422, "Status must be PLAN, DONE or CANCELLED")
    return {"VITEMNM": sName, "VJENIS": (" ".join(str(pIn.get("jenis") or "").split())[:40] or None),
            "MBUDGET": to_d128(_money(pIn.get("budget"), "Budget", False)),
            "MESTIMATE": to_d128(d) if (d := _money(pIn.get("estimate"), "Estimate")) is not None else None,
            "MDEAL": to_d128(d) if (d := _money(pIn.get("deal"), "Actual price")) is not None else None,
            "ALINKS": _links(pIn.get("links")), "VNOTE": (str(pIn.get("note") or "").strip()[:300] or None),
            "VSTATUS": sStatus, "VSPLIT": _split(pDb, pGoal, pUser, pIn.get("split"))}


# =========================
# CRUD
# =========================
def create(pDb, pUser: dict, pGoalId: int, pIn: dict) -> dict:
    vGoal = _goal(pDb, pUser, pGoalId, True)
    iParent = pIn.get("parentId")
    sKind = str(pIn.get("kind") or "").upper()
    if sKind not in aKINDS:
        raise TxnError(422, "Choose what to add: pos, group or item")
    if iParent is None:
        if sKind != "POS":
            raise TxnError(422, "Groups and items must be inside a pos")
    else:
        vP = pDb[sCOL_I].find_one({"IITEMID": int(iParent), "IGOALID": pGoalId})
        if not vP:
            raise TxnError(404, "Parent not found")
        if sKind == "POS" or vP["VKIND"] == "ITEM" or (sKind == "GROUP" and vP["VKIND"] != "POS"):
            raise TxnError(422, "Pos > group > item: this cannot be added here")
        iParent = vP["IITEMID"]
    vF = _clean(pDb, pUser, vGoal, pIn)
    _assert_budget(sKind, vF, False)
    _assert_done_ok(pDb, None, vF["VSTATUS"], vF["MDEAL"])
    _assert_unique_name(pDb, pGoalId, iParent, sKind, vF["VITEMNM"])
    iSort = pDb[sCOL_I].count_documents({"IGOALID": pGoalId, "IPARENTID": iParent})
    dNow = now_utc()
    vDoc = dict(vF, IITEMID=next_seq(pDb, "SE_MSTGOALITEMS"), IGOALID=pGoalId, IPARENTID=iParent, VKIND=sKind,
                ISORT=iSort, DCREATED=dNow, DUPDATED=dNow, IUPDBY=pUser["IUSERID"])
    pDb[sCOL_I].insert_one(vDoc)
    write_audit(pDb, pUser["IUSERID"], "GOAL_ITEM_ADDED", "GOAL", pGoalId, {"Item": vDoc["IITEMID"], "Name": vF["VITEMNM"]})
    return {"ItemId": vDoc["IITEMID"]}


def _assert_unique_name(pDb, pGoalId: int, pParent, pKind: str, pName: str, pExcept: int | None = None) -> None:
    """Nama kembar di tempat yang sama (pos, kelompok, atau item; huruf besar/kecil sama saja) membingungkan.
    Kelompok kembar: arahkan untuk menambah item ke kelompok yang sudah ada."""
    vSame = pDb[sCOL_I].find_one({"IGOALID": pGoalId, "IPARENTID": pParent, "IITEMID": {"$ne": pExcept},
                                  "VITEMNM": {"$regex": f"^\\s*{re.escape(pName.strip())}\\s*$", "$options": "i"}})
    if not vSame:
        return
    if vSame["VKIND"] == pKind and pKind != "ITEM":
        sWhat = "Pos" if pKind == "POS" else "Group"
        raise TxnError(409, f"{sWhat} '{vSame['VITEMNM']}' already exists here. Add the items into it instead.")
    raise TxnError(409, f"'{vSame['VITEMNM']}' already exists here. Use a different name, or edit the existing one.")


def _move(pDb, vN: dict, pNewParent) -> dict:
    """Pindah ke pos / kelompok lain dalam goal yang sama. Kelompok tanpa isi yang dipindah ke dalam kelompok
    otomatis menjadi item (pembayaran tetap tertaut). Mengembalikan field yang berubah."""
    if pNewParent in (None, "") or int(pNewParent) == (vN.get("IPARENTID") or 0):
        return {}
    if vN["VKIND"] == "POS":
        raise TxnError(422, "A pos cannot be moved")
    vP = pDb[sCOL_I].find_one({"IITEMID": int(pNewParent), "IGOALID": vN["IGOALID"]})
    if not vP or vP["VKIND"] == "ITEM":
        raise TxnError(422, "Move it into a pos or a group")
    if vP["IITEMID"] in _subtree_ids(pDb, vN["IGOALID"], vN["IITEMID"]):
        raise TxnError(422, "Cannot move it inside itself")
    sKind = vN["VKIND"]
    if sKind == "GROUP" and vP["VKIND"] == "GROUP":
        if pDb[sCOL_I].count_documents({"IPARENTID": vN["IITEMID"]}):
            raise TxnError(422, "A group with items cannot go inside another group. Move its items instead.")
        sKind = "ITEM"
    return {"IPARENTID": vP["IITEMID"], "VKIND": sKind,
            "ISORT": pDb[sCOL_I].count_documents({"IGOALID": vN["IGOALID"], "IPARENTID": vP["IITEMID"]})}


def _paid_item(pDb, pItemId: int) -> Decimal:
    dT = sum((to_dec(t["MAMOUNT"]) for t in pDb[sCOL_T].find(
        {"IGITEMID": pItemId, "VSTATUS": "ACTIVE", "ISPLITID": None}, {"MAMOUNT": 1})), dZERO)
    return dT + sum((to_dec(s["MTOTAL"]) for s in pDb[sCOL_S].find(
        {"IGITEMID": pItemId, "VSTATUS": "ACTIVE"}, {"MTOTAL": 1})), dZERO)


def _assert_budget(pKind: str, pF: dict, bHasKids: bool) -> None:
    """Item wajib punya anggaran (> 0). Pos / kelompok boleh 0: anggarannya ikut jumlah isinya."""
    if pKind == "ITEM" and not bHasKids and pF["VSTATUS"] != "CANCELLED" and to_dec(pF["MBUDGET"]) <= 0:
        raise TxnError(422, "Fill in the budget. If you don't know yet, enter an estimate; you can change it later")


def _assert_done_ok(pDb, pItemId: int | None, pStatus: str, pDeal) -> None:
    """Selesai/lunas butuh harga deal atau pembayaran; tanpa itu realisasi 0 terbaca 'hemat' penuh."""
    if pStatus == "DONE" and pDeal is None and (pItemId is None or _paid_item(pDb, pItemId) <= 0):
        raise TxnError(422, "Fill in the deal price before marking it done (0 is fine for a gift), or record its payment first")


def update(pDb, pUser: dict, pItemId: int, pIn: dict) -> dict:
    vN, vGoal = _node(pDb, pUser, pItemId)
    vF = _clean(pDb, pUser, vGoal, pIn, vN)
    bKids = bool(pDb[sCOL_I].count_documents({"IPARENTID": pItemId}))
    vMv = _move(pDb, vN, pIn.get("moveTo"))
    _assert_budget(vMv.get("VKIND", vN["VKIND"]), vF, bKids)
    if not bKids:
        _assert_done_ok(pDb, pItemId, vF["VSTATUS"], vF["MDEAL"])
    vF.update(vMv)
    # cek nama kembar hanya kalau nama / tempatnya berubah (data lama yang sudah kembar tetap bisa diubah lainnya)
    if vF["VITEMNM"].strip().lower() != (vN.get("VITEMNM") or "").strip().lower() or vMv.get("IPARENTID") is not None:
        _assert_unique_name(pDb, vN["IGOALID"], vF.get("IPARENTID", vN.get("IPARENTID")), vF.get("VKIND", vN["VKIND"]),
                            vF["VITEMNM"], pItemId)
    vDiff = {k: [str(vN.get(k)), str(v)] for k, v in vF.items() if str(vN.get(k)) != str(v)}
    if vDiff:
        pDb[sCOL_I].update_one({"IITEMID": pItemId}, {"$set": dict(vF, DUPDATED=now_utc(), IUPDBY=pUser["IUSERID"])})
        write_audit(pDb, pUser["IUSERID"], "GOAL_ITEM_UPDATED", "GOAL", vN["IGOALID"], dict(vDiff, Item=pItemId))
    return {"ItemId": pItemId}


def set_status(pDb, pUser: dict, pItemId: int, pStatus: str) -> None:
    """Dipakai setelah 'Catat pembayaran': tandai item sudah dibeli / lunas (atau kembalikan ke rencana)."""
    vN, _ = _node(pDb, pUser, pItemId)
    sStatus = str(pStatus or "").upper()
    if sStatus not in ("PLAN", "DONE", "CANCELLED"):
        raise TxnError(422, "Status must be PLAN, DONE or CANCELLED")
    if pDb[sCOL_I].count_documents({"IPARENTID": pItemId}):
        raise TxnError(422, "Status is set on items, not on a pos or group that has items")
    _assert_done_ok(pDb, pItemId, sStatus, vN.get("MDEAL"))
    pDb[sCOL_I].update_one({"IITEMID": pItemId}, {"$set": {"VSTATUS": sStatus, "DUPDATED": now_utc(), "IUPDBY": pUser["IUSERID"]}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_ITEM_STATUS", "GOAL", vN["IGOALID"], {"Item": pItemId, "Status": sStatus})


def clear_envelope(pDb, pUser: dict, pItemId: int) -> None:
    """'Samakan dengan rincian': hapus batas anggaran pos / kelompok, sehingga anggaran = jumlah isinya."""
    vN, _ = _node(pDb, pUser, pItemId)
    if not pDb[sCOL_I].count_documents({"IPARENTID": pItemId}):
        raise TxnError(422, "This has no items yet, so its budget is filled in directly")
    pDb[sCOL_I].update_one({"IITEMID": pItemId}, {"$set": {"MBUDGET": to_d128(dZERO), "DUPDATED": now_utc(), "IUPDBY": pUser["IUSERID"]}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_ITEM_UPDATED", "GOAL", vN["IGOALID"],
                {"Item": pItemId, "MBUDGET": [str(vN.get("MBUDGET")), "0"]})


def delete(pDb, pUser: dict, pItemId: int) -> None:
    vN, _ = _node(pDb, pUser, pItemId)
    aIds = _subtree_ids(pDb, vN["IGOALID"], pItemId)
    if pDb[sCOL_T].count_documents({"IGITEMID": {"$in": aIds}, "VSTATUS": "ACTIVE"}) or \
            pDb[sCOL_S].count_documents({"IGITEMID": {"$in": aIds}, "VSTATUS": "ACTIVE"}):
        raise TxnError(409, "This has payments linked. Unlink them first, or mark it cancelled instead.")
    pDb[sCOL_I].delete_many({"IITEMID": {"$in": aIds}})
    pDb["MYFFAFIN_TXNGOALAGENDA"].update_many({"IGITEMID": {"$in": aIds}}, {"$set": {"IGITEMID": None}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_ITEM_DELETED", "GOAL", vN["IGOALID"], {"Item": pItemId, "Name": vN["VITEMNM"]})


def _subtree_ids(pDb, pGoalId: int, pRootId: int) -> list[int]:
    aAll = list(pDb[sCOL_I].find({"IGOALID": pGoalId}, {"IITEMID": 1, "IPARENTID": 1}))
    aOut, aStack = [], [pRootId]
    while aStack:
        i = aStack.pop()
        aOut.append(i)
        aStack += [n["IITEMID"] for n in aAll if n.get("IPARENTID") == i]
    return aOut


# =========================
# TAUTAN TRANSAKSI / SPLIT
# =========================
def check_link(pDb, pUser: dict, pItemId) -> dict | None:
    """Dipakai form transaksi / split / tarik goal: validasi node tujuan. None bila tidak ditautkan."""
    if not pItemId:
        return None
    vN, vGoal = _node(pDb, pUser, int(pItemId))
    return {"IGITEMID": vN["IITEMID"], "IGOALID": vGoal["IGOALID"]}


def link(pDb, pUser: dict, pItemId: int, pTransIds: list, pSplitIds: list) -> dict:
    vN, vGoal = _node(pDb, pUser, pItemId)
    vSet = {"IGITEMID": vN["IITEMID"], "IGOALID": vGoal["IGOALID"]}
    aOwners = [pUser["IUSERID"]] + ([partner_of(pDb, pUser)["IUSERID"]] if vGoal["VSCOPE"] == "JOINT" and partner_of(pDb, pUser) else [])
    nT = pDb[sCOL_T].update_many({"ITRANSID": {"$in": [int(i) for i in pTransIds or []]}, "VSTATUS": "ACTIVE",
                                  "VTRANSTYPE": "EXPENSE", "ISPLITID": None, "IUSERID": {"$in": aOwners}},
                                 {"$set": vSet}).modified_count
    nS = pDb[sCOL_S].update_many({"ISPLITID": {"$in": [int(i) for i in pSplitIds or []]}, "VSTATUS": "ACTIVE",
                                  "ICREATORID": {"$in": aOwners}}, {"$set": vSet}).modified_count
    write_audit(pDb, pUser["IUSERID"], "GOAL_ITEM_LINKED", "GOAL", vGoal["IGOALID"],
                {"Item": pItemId, "Trans": pTransIds, "Splits": pSplitIds})
    return {"Linked": nT + nS}


def unlink(pDb, pUser: dict, pTransId: int | None, pSplitId: int | None) -> None:
    sCol, vQ = (sCOL_T, {"ITRANSID": int(pTransId)}) if pTransId else (sCOL_S, {"ISPLITID": int(pSplitId or 0)})
    vDoc = pDb[sCol].find_one(vQ)
    if not vDoc or not vDoc.get("IGITEMID"):
        raise TxnError(404, "Link not found")
    _goal(pDb, pUser, vDoc["IGOALID"])
    pDb[sCol].update_one(vQ, {"$set": {"IGITEMID": None, "IGOALID": None}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_ITEM_UNLINKED", "GOAL", vDoc["IGOALID"], vQ)


def candidates(pDb, pUser: dict, pGoalId: int) -> list[dict]:
    """Transaksi expense & split bill aktif yang belum ditautkan (12 bulan terakhir), untuk 'Tautkan transaksi lama'."""
    vGoal = _goal(pDb, pUser, pGoalId)
    vPartner = partner_of(pDb, pUser)
    aOwners = [pUser["IUSERID"]] + ([vPartner["IUSERID"]] if vGoal["VSCOPE"] == "JOINT" and vPartner else [])
    vNames = {u["IUSERID"]: u.get("VDISPNAME") or u["VUSERNAME"] for u in pDb["MYFFAFIN_MSTUSERS"].find()}
    vCats = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    vW = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb["MYFFAFIN_MSTWALLETS"].find()}
    dFrom = now_utc().replace(year=now_utc().year - 1)
    aOut = []
    for t in pDb[sCOL_T].find({"IUSERID": {"$in": aOwners}, "VSTATUS": "ACTIVE", "VTRANSTYPE": "EXPENSE",
                               "ISPLITID": None, "IGITEMID": {"$in": [None]}, "DTRANSDT": {"$gte": dFrom},
                               "VSOURCE": {"$in": ["MANUAL", "GOALSPEND", "RECUR"]}}).sort("DTRANSDT", -1).limit(300):
        aOut.append({"Kind": "TRANS", "Id": t["ITRANSID"], "Date": wib_date(t["DTRANSDT"]).isoformat(),
                     "Category": vCats.get(t.get("ICATID")), "Wallet": vW.get(t.get("IWALLETID")),
                     "Note": t.get("VNOTE"), "Amount": out(t["MAMOUNT"]), "By": vNames.get(t["IUSERID"])})
    for s in pDb[sCOL_S].find({"ICREATORID": {"$in": aOwners}, "VSTATUS": "ACTIVE", "IGITEMID": {"$in": [None]},
                               "DSPLITDT": {"$gte": dFrom}}).sort("DSPLITDT", -1).limit(100):
        aOut.append({"Kind": "SPLIT", "Id": s["ISPLITID"], "Date": wib_date(s["DSPLITDT"]).isoformat(),
                     "Category": vCats.get(s.get("ICATID")), "Wallet": vW.get(s.get("IWALLETID")),
                     "Note": s.get("VNOTE"), "Amount": out(s["MTOTAL"]), "By": vNames.get(s["ICREATORID"]),
                     "IsSplit": True})
    aOut.sort(key=lambda x: x["Date"], reverse=True)
    return aOut


# =========================
# POHON + ANGKA
# =========================
def _payments(pDb, pGoalIds: list[int]) -> list[dict]:
    aOut = []
    aT = list(pDb[sCOL_T].find({"IGOALID": {"$in": pGoalIds}, "IGITEMID": {"$ne": None}, "VSTATUS": "ACTIVE",
                                "ISPLITID": None}))
    # belanja dari tabungan goal: dibatalkan lewat entri goal-nya (bukan dari Expense)
    vGx = {x["ITRANSID"]: x["IGLTRXID"] for x in pDb[sCOL_X].find(
        {"ITRANSID": {"$in": [t["ITRANSID"] for t in aT if t.get("VSOURCE") == "GOALSPEND"]}, "VSTATUS": "ACTIVE"},
        {"ITRANSID": 1, "IGLTRXID": 1})} if aT else {}
    for t in aT:
        aOut.append({"Item": t["IGITEMID"], "Kind": "TRANS", "Id": t["ITRANSID"], "Amount": to_dec(t["MAMOUNT"]),
                     "FromGoal": t.get("VSOURCE") == "GOALSPEND", "Date": t["DTRANSDT"], "User": t["IUSERID"],
                     "Note": t.get("VNOTE"), "Cat": t.get("ICATID"), "Wallet": t.get("IWALLETID"),
                     "Source": t.get("VSOURCE"), "Period": t.get("VPERIODCD"), "GoalTrxId": vGx.get(t["ITRANSID"])})
    for s in pDb[sCOL_S].find({"IGOALID": {"$in": pGoalIds}, "IGITEMID": {"$ne": None}, "VSTATUS": "ACTIVE"}):
        aOut.append({"Item": s["IGITEMID"], "Kind": "SPLIT", "Id": s["ISPLITID"], "Amount": to_dec(s["MTOTAL"]),
                     "FromGoal": False, "Date": s["DSPLITDT"], "User": s["ICREATORID"], "Note": s.get("VNOTE"),
                     "Cat": s.get("ICATID"), "Wallet": s.get("IWALLETID"), "Source": "SPLIT", "Period": s.get("VPERIODCD"),
                     # bagian masing-masing: pembuat menanggung MMYSHARE, pasangan MPRTSHARE (lewat utang / bayar sendiri)
                     "Shares": {str(s["ICREATORID"]): to_dec(s.get("MMYSHARE")),
                                str(s["IPARTNERID"]): to_dec(s.get("MPRTSHARE"))}})
    return aOut


def _rp(d: Decimal) -> Decimal:
    """Bulatkan ke rupiah (tampilan bagian per orang)."""
    return d.quantize(Decimal(1), rounding="ROUND_HALF_UP")


def _attrib(p: dict, vSplit: dict) -> dict:
    """Siapa yang terhitung sudah membayar dari satu pembayaran: {str(user): nominal}.
    Uang bulanan -> pembayar; split bill -> bagian masing-masing; tabungan goal (uang berdua) -> dibagi persen item."""
    if p["Kind"] == "SPLIT":
        return dict(p["Shares"])
    if p["FromGoal"] and vSplit and len(vSplit) > 1:
        return {k: p["Amount"] * Decimal(v) / 100 for k, v in vSplit.items()}
    return {str(p["User"]): p["Amount"]}


def item_budget_totals(pDb, pGoalIds: list[int]) -> dict:
    """{IGOALID: total anggaran} untuk goal yang punya pos (dipakai sebagai target hitung tabungan)."""
    def calc():
        vOut = {}
        aAll = list(pDb[sCOL_I].find({"IGOALID": {"$in": pGoalIds}}))
        vKids = {}
        for n in aAll:
            vKids.setdefault(n.get("IPARENTID"), []).append(n)

        def bud(n):
            if n.get("VSTATUS") == "CANCELLED":
                return dZERO
            k = vKids.get(n["IITEMID"])
            return max(to_dec(n.get("MBUDGET")), sum((bud(c) for c in k), dZERO)) if k else to_dec(n.get("MBUDGET"))
        for n in aAll:
            if n.get("IPARENTID") is None:
                vOut[n["IGOALID"]] = vOut.get(n["IGOALID"], dZERO) + bud(n)
        return vOut
    return cached(("gitems_tot", tuple(sorted(pGoalIds))), calc)


def effective_target(pDb, pGoal: dict) -> Decimal:
    """Target untuk hitung kebutuhan tabungan: total anggaran pos (bila ada), selain itu target awal."""
    vTot = item_budget_totals(pDb, [pGoal["IGOALID"]])
    return vTot[pGoal["IGOALID"]] if pGoal["IGOALID"] in vTot else to_dec(pGoal["MTARGET"])


# =========================
# JADWAL BAYAR (termin) - item / pos tanpa rincian
# ATERMS: [{VNAME, VMODE: RP|PCT|REST, NVAL, DDUE}] ; termin terakhir selalu REST (= sisa dari dasar)
# Dasar = harga deal; kalau belum ada, anggaran. Pembayaran dibagikan ke termin dari yang paling awal (urutan termin).
# =========================
nMAX_TERMS = 12


def calc_terms(aTerms: list, dBase: Decimal, dPaid: Decimal, dToday) -> tuple[list[dict], bool]:
    aOut, dFixed = [], dZERO
    for t in aTerms:
        if t["VMODE"] == "PCT":
            d = (dBase * to_dec(t["NVAL"]) / 100).quantize(Decimal("1"))
        elif t["VMODE"] == "RP":
            d = to_dec(t["NVAL"])
        else:
            d = None
        if d is not None:
            dFixed += d
        aOut.append([t, d])
    bOver = dFixed > dBase
    for r in aOut:
        if r[1] is None:
            r[1] = max(dZERO, dBase - dFixed)
    dLeft = max(dZERO, dPaid)
    aRes = []
    for i, (t, d) in enumerate(aOut):
        dP = min(dLeft, d)
        dLeft -= dP
        sDue = t["DDUE"]
        bPaid = d > 0 and dP >= d
        nDays = (date.fromisoformat(sDue) - dToday).days
        aRes.append({"No": i + 1, "Name": t["VNAME"], "Mode": t["VMODE"],
                     "Value": out(to_dec(t["NVAL"])) if t.get("NVAL") is not None else None,
                     "Amount": out(d), "Due": sDue, "Paid": out(dP), "Remaining": out(d - dP),
                     "Status": "Paid" if bPaid else "Partial" if dP > 0 else "None",
                     "Late": not bPaid and d > 0 and nDays < 0, "DaysLeft": nDays})
    return aRes, bOver


def set_terms(pDb, pUser: dict, pItemId: int, pTerms: list) -> None:
    vN, _ = _node(pDb, pUser, pItemId)
    if pDb[sCOL_I].count_documents({"IPARENTID": pItemId}):
        raise TxnError(409, "Payment schedules are set on items (or a pos without contents)")
    aIn = list(pTerms or [])
    if not aIn:
        pDb[sCOL_I].update_one({"IITEMID": pItemId}, {"$set": {"ATERMS": [], "DUPDATED": now_utc()}})
        write_audit(pDb, pUser["IUSERID"], "GOAL_TERMS_CLEARED", "GOAL", vN["IGOALID"], {"Item": pItemId})
        return
    if len(aIn) > nMAX_TERMS:
        raise TxnError(422, f"At most {nMAX_TERMS} installments")
    aOut = []
    for i, t in enumerate(aIn):
        t = t if isinstance(t, dict) else {}
        sName = " ".join(str(t.get("name") or "").split())[:60]
        if not sName:
            raise TxnError(422, "Give every installment a name")
        try:
            sDue = date.fromisoformat(str(t.get("due") or "")[:10]).isoformat()
        except ValueError:
            raise TxnError(422, f"Choose the due date of '{sName}'") from None
        bLast = i == len(aIn) - 1
        sMode = "REST" if bLast else str(t.get("mode") or "RP").upper()
        nVal = None
        if sMode == "PCT":
            try:
                dV = Decimal(str(t.get("value")).replace(",", "."))
            except (ArithmeticError, ValueError):
                dV = Decimal(-1)
            if not Decimal(0) < dV <= 100:
                raise TxnError(422, f"'{sName}': percent must be 1-100")
            nVal = to_d128(dV)
        elif sMode == "RP":
            dV = _money(t.get("value"), sName, False)
            if dV <= 0:
                raise TxnError(422, f"'{sName}': amount must be greater than 0")
            nVal = to_d128(dV)
        elif sMode != "REST":
            raise TxnError(422, "Installment type must be Rp or %")
        aOut.append({"VNAME": sName, "VMODE": sMode, "NVAL": nVal, "DDUE": sDue})
    pDb[sCOL_I].update_one({"IITEMID": pItemId}, {"$set": {"ATERMS": aOut, "DUPDATED": now_utc(),
                                                          "IUPDBY": pUser["IUSERID"]}})
    write_audit(pDb, pUser["IUSERID"], "GOAL_TERMS_SET", "GOAL", vN["IGOALID"], {"Item": pItemId, "Terms": len(aOut)})


def tree(pDb, pUser: dict, pGoalId: int) -> dict:
    vGoal = pDb[sCOL_G].find_one({"IGOALID": pGoalId})
    if not vGoal:
        raise TxnError(404, "Goal not found")
    vPartner = partner_of(pDb, pUser)
    aUsers = [u for u in pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"})]
    vNames = {u["IUSERID"]: u.get("VDISPNAME") or u["VUSERNAME"] for u in pDb["MYFFAFIN_MSTUSERS"].find()}
    vCats = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    vW = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb["MYFFAFIN_MSTWALLETS"].find()}
    aPeople = [pUser["IUSERID"]] + ([vPartner["IUSERID"]] if vGoal["VSCOPE"] == "JOINT" and vPartner else [])
    vDefault = {str(u): int(share_of(vGoal, u) * 100) for u in aPeople} if vGoal["VSCOPE"] == "JOINT" \
        else {str(vGoal["IOWNERID"]): 100}
    aAll = sorted(pDb[sCOL_I].find({"IGOALID": pGoalId}), key=lambda n: (n.get("ISORT", 0), n["IITEMID"]))
    vKids = {}
    for n in aAll:
        vKids.setdefault(n.get("IPARENTID"), []).append(n)
    vPay = {}
    for p in _payments(pDb, [pGoalId]):
        vPay.setdefault(p["Item"], []).append(p)
    vOwe = {str(u): dZERO for u in vDefault}
    dToday = today_wib()
    vAgenda = {}
    for a in pDb["MYFFAFIN_TXNGOALAGENDA"].find({"IGOALID": pGoalId, "IGITEMID": {"$ne": None}},
                                                {"IGITEMID": 1, "IAGENDAID": 1, "VTITLE": 1, "DTARGET": 1, "VSTATUS": 1}):
        vAgenda.setdefault(a["IGITEMID"], []).append(
            {"AgendaId": a.get("IAGENDAID"), "Title": a["VTITLE"], "Target": a["DTARGET"], "Done": a["VSTATUS"] == "DONE"})

    def own_paid_by(aPays, vEff):
        vP = {k: dZERO for k in vDefault}
        for p in aPays:
            for k, d in _attrib(p, vEff).items():
                vP[k] = vP.get(k, dZERO) + d
        return vP

    def build(n, vSplitIn):
        vSplit = n.get("VSPLIT") or vSplitIn
        vEff = vSplit or vDefault
        aPays = vPay.get(n["IITEMID"], [])
        dOwn = sum((p["Amount"] for p in aPays), dZERO)
        vPaidBy = own_paid_by(aPays, vEff)
        aKids = [build(c, vSplit) for c in vKids.get(n["IITEMID"], [])]
        bCancel = n.get("VSTATUS") == "CANCELLED"
        aLive = [k for k in aKids if k["Status"] != "CANCELLED"]
        dUnalloc = dZERO
        bNeedDeal = False
        if aKids:
            dKidsBud = sum((k["_bud"] for k in aLive), dZERO)
            dEnv = dZERO if bCancel else to_dec(n.get("MBUDGET"))
            dBud = max(dEnv, dKidsBud)
            dUnalloc = max(dZERO, dEnv - dKidsBud)
            dPaid = dOwn + sum((k["_paid"] for k in aKids), dZERO)
            aAct = [k for k in aLive if k["_act"] is not None]
            dAct = sum((k["_act"] for k in aAct), dZERO) if aAct else None
            dActBud = sum((k["_actbud"] for k in aAct), dZERO)
            dRem = sum((k["_rem"] for k in aLive), dZERO) + dUnalloc - dOwn
            nLeaf = sum(k["Leaves"] for k in aLive)
            nDone = sum(k["Done"] for k in aLive)
            sPay = ("Paid" if nLeaf and nDone == nLeaf and dUnalloc == 0 else "Partial" if dPaid > 0 else "None")
            # bagian per orang induk = jumlah bagian isinya + sisa batas yang belum dirinci (persen induk)
            vShare = {k: sum((k2["_share"].get(k, dZERO) for k2 in aLive), dZERO)
                      + dUnalloc * Decimal(vEff.get(k, 0)) / 100 for k in vDefault}
            for k2 in aKids:
                for k, d in k2["_paidby"].items():
                    vPaidBy[k] = vPaidBy.get(k, dZERO) + d
        else:
            dBud = dZERO if bCancel else to_dec(n.get("MBUDGET"))
            dPaid = dOwn
            # selesai tanpa harga deal & tanpa pembayaran (data lama): belum dianggap selesai, minta harga deal
            bNeedDeal = not bCancel and n.get("VSTATUS") == "DONE" and n.get("MDEAL") is None and dPaid <= 0
            dAct = None if bCancel or bNeedDeal else (to_dec(n["MDEAL"]) if n.get("MDEAL") is not None
                                                      else (dPaid if n.get("VSTATUS") == "DONE" else None))
            dActBud = dBud if dAct is not None else dZERO
            bDone = not bCancel and not bNeedDeal and (n.get("VSTATUS") == "DONE"
                                                       or (dAct is not None and dAct > 0 and dPaid >= dAct))
            nLeaf, nDone = (0, 0) if bCancel else (1, 1 if bDone else 0)
            sPay = "Paid" if bDone else ("Partial" if dPaid > 0 else "None")
            dRem = dZERO if bCancel else (dAct if dAct is not None else dBud) - dPaid
            dBase = dZERO if bCancel else (dAct if dAct is not None else dBud)
            vShare = {k: dBase * Decimal(vEff.get(k, 0)) / 100 for k in vDefault}
            if not bCancel:  # tanggungan per orang dari daun
                for k, pct in vEff.items():
                    if k in vOwe:
                        vOwe[k] += dBase * Decimal(pct) / 100
        aTerms, bTermsOver = [], False
        if not aKids and not bCancel and n.get("ATERMS"):
            dTBase = to_dec(n["MDEAL"]) if n.get("MDEAL") is not None else dBud
            aTerms, bTermsOver = calc_terms(n["ATERMS"], dTBase, dPaid, dToday)
        return {
            "ItemId": n["IITEMID"], "ParentId": n.get("IPARENTID"), "Kind": n["VKIND"], "Name": n["VITEMNM"],
            "Jenis": n.get("VJENIS"), "Budget": out(dBud), "OwnBudget": out(to_dec(n.get("MBUDGET"))),
            "Unallocated": out(dUnalloc),
            "KidsOver": bool(aKids and to_dec(n.get("MBUDGET")) > 0
                             and sum((k["_bud"] for k in aLive), dZERO) > to_dec(n.get("MBUDGET"))),
            "Estimate": out(n["MESTIMATE"]) if n.get("MESTIMATE") is not None else None,
            "Deal": out(n["MDEAL"]) if n.get("MDEAL") is not None else None,
            "Actual": out(dAct) if dAct is not None else None,
            "Diff": out(dActBud - dAct) if dAct is not None else None,
            "Paid": out(dPaid), "Remaining": out(dRem),
            "PayStatus": "Cancelled" if bCancel else sPay, "Status": n.get("VSTATUS", "PLAN"),
            # ditandai Lunas tapi belum ada pembayaran tertaut (sering: expense tertaut ke item lain)
            "NoProof": bool(not aKids and bDone and dPaid <= 0),
            "Links": n.get("ALINKS") or [], "Note": n.get("VNOTE"),
            "Split": n.get("VSPLIT"), "SplitEff": vSplit or vDefault,
            "EstimateOver": bool(n.get("MESTIMATE") is not None and not aKids
                                 and to_dec(n["MESTIMATE"]) > to_dec(n.get("MBUDGET"))),
            "Leaves": nLeaf, "Done": nDone, "Children": aKids, "NeedDeal": bool(not aKids and bNeedDeal),
            "BudgetMissing": bool(not aKids and not bCancel and to_dec(n.get("MBUDGET")) <= 0),
            "Terms": aTerms, "TermsOver": bTermsOver,
            "TermsBase": ("deal" if n.get("MDEAL") is not None else "budget") if aTerms else None,
            "NextTerm": next(({"Name": t["Name"], "Amount": t["Remaining"], "Due": t["Due"], "Late": t["Late"],
                               "DaysLeft": t["DaysLeft"]} for t in aTerms if t["Status"] != "Paid"), None),
            "Agendas": sorted(vAgenda.get(n["IITEMID"], []), key=lambda x: x["Target"]),
            "Payments": [{"Kind": p["Kind"], "Id": p["Id"], "Amount": out(p["Amount"]), "FromGoal": p["FromGoal"],
                          "Date": wib_date(p["Date"]).isoformat(), "By": vNames.get(p["User"]),
                          "Category": vCats.get(p["Cat"]), "Wallet": vW.get(p["Wallet"]), "Note": p["Note"],
                          "Source": p["Source"], "Period": p["Period"], "GoalTrxId": p.get("GoalTrxId"),
                          "Mine": p["User"] == pUser["IUSERID"],
                          # batalkan di tempat: milik sendiri, dari uang bulanan / tabungan goal / split bill buatan sendiri
                          "CanVoid": p["User"] == pUser["IUSERID"] and (
                              p["Source"] in ("MANUAL", "SPLIT") or (p["Source"] == "GOALSPEND" and p.get("GoalTrxId")))}
                         for p in sorted(aPays, key=lambda x: x["Date"])],
            # dibulatkan ke rupiah: 70% x Rp 23.424 = Rp 16.396,8 -> Rp 16.397
            "PerPerson": [{"UserId": u, "Name": vNames.get(u), "Pct": vEff.get(str(u), 0),
                           "Share": out(_rp(vShare.get(str(u), dZERO))), "Paid": out(_rp(vPaidBy.get(str(u), dZERO))),
                           "Remaining": out(_rp(max(dZERO, vShare.get(str(u), dZERO) - vPaidBy.get(str(u), dZERO))))}
                          for u in aPeople] if len(aPeople) > 1 else [],
            "_bud": dBud, "_paid": dPaid, "_act": dAct, "_actbud": dActBud, "_rem": dRem,
            "_share": vShare, "_paidby": vPaidBy,
        }

    aRoots = [build(n, None) for n in vKids.get(None, [])]
    vPaidPerson = {}
    for r in aRoots:
        for k, d in r["_paidby"].items():
            vPaidPerson[k] = vPaidPerson.get(k, dZERO) + d

    def clean(x):
        for k in ("_bud", "_paid", "_act", "_actbud", "_rem", "_share", "_paidby"):
            x.pop(k, None)
        for c in x["Children"]:
            clean(c)
        return x
    aLive = [r for r in aRoots if r["Status"] != "CANCELLED"]
    dBud = sum((r["_bud"] for r in aLive), dZERO)
    dPaid = sum((r["_paid"] for r in aRoots), dZERO)
    aAct = [r for r in aLive if r["_act"] is not None]
    dAct = sum((r["_act"] for r in aAct), dZERO)
    dActBud = sum((r["_actbud"] for r in aAct), dZERO)
    dFromGoal = sum((p["Amount"] for ps in vPay.values() for p in ps if p["FromGoal"]), dZERO)
    return {
        "GoalId": pGoalId, "Name": vGoal["VGOALNM"], "Scope": vGoal["VSCOPE"],
        "CanEdit": vGoal["VSCOPE"] == "JOINT" or vGoal["IOWNERID"] == pUser["IUSERID"],
        "Status": vGoal["VSTATUS"], "EventDate": vGoal.get("VEVENTDT"), "Today": today_wib().isoformat(),
        "RepeatMonths": vGoal.get("IREPEATM"),
        "Created": wib_date(vGoal["DCREATED"]).isoformat() if vGoal.get("DCREATED") else None,
        "People": [{"UserId": u, "Name": vNames.get(u), "IsMe": u == pUser["IUSERID"],
                    "DefaultPct": vDefault.get(str(u), 0), "Owe": out(_rp(vOwe.get(str(u), dZERO))),
                    "Paid": out(_rp(vPaidPerson.get(str(u), dZERO))),
                    "Left": out(_rp(max(dZERO, vOwe.get(str(u), dZERO) - vPaidPerson.get(str(u), dZERO))))} for u in aPeople],
        "Summary": {"TargetStart": out(vGoal["MTARGET"]), "Budget": out(dBud),
                    "BudgetVsStart": out(dBud - to_dec(vGoal["MTARGET"])),
                    "Actual": out(dAct), "Diff": out(dActBud - dAct), "Paid": out(dPaid),
                    "PaidFromGoal": out(dFromGoal), "PaidMonthly": out(dPaid - dFromGoal),
                    "Remaining": out(sum((r["_rem"] for r in aLive), dZERO)),
                    "Leaves": sum(r["Leaves"] for r in aLive), "Done": sum(r["Done"] for r in aLive)},
        "Items": [clean(r) for r in aRoots],
        "Users": [{"UserId": u["IUSERID"], "Name": vNames.get(u["IUSERID"])} for u in aUsers],
    }


def options(pDb, pUser: dict) -> list[dict]:
    """Untuk form transaksi: goal aktif yang bisa diubah user + daftar pos/kelompok/item (datar, dengan jalur)."""
    vPartner = partner_of(pDb, pUser)
    aGoals = [g for g in pDb[sCOL_G].find({"VSTATUS": "ACTIVE"})
              if g["VSCOPE"] == "JOINT" or g["IOWNERID"] == pUser["IUSERID"]]
    aIds = [g["IGOALID"] for g in aGoals]
    aAll = sorted(pDb[sCOL_I].find({"IGOALID": {"$in": aIds}, "VSTATUS": {"$ne": "CANCELLED"}}),
                  key=lambda n: (n.get("ISORT", 0), n["IITEMID"]))
    vById = {n["IITEMID"]: n for n in aAll}
    from services.wallet.wallet_service import reserved_by_wallet
    aMyW = [w for w in pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": pUser["IUSERID"], "VSTATUS": "ACTIVE"})]
    vPaidBy = {}
    aPaysAll = _payments(pDb, [g["IGOALID"] for g in aGoals])
    for p in aPaysAll:
        vPaidBy[p["Item"]] = vPaidBy.get(p["Item"], dZERO) + p["Amount"]
    vPayByItem = {}
    for p in aPaysAll:
        vPayByItem.setdefault(p["Item"], []).append(p)
    sMe = str(pUser["IUSERID"])

    def my_remaining(n, vSplitEff):
        """Sisa bagian saya di item: (deal atau anggaran) x persen saya - yang sudah saya bayar."""
        dBase = to_dec(n["MDEAL"] if n.get("MDEAL") is not None else n.get("MBUDGET"))
        vEff = vSplitEff or {sMe: 100}
        dMine = dBase * Decimal(vEff.get(sMe, 0)) / 100
        dPaid = sum((_attrib(p, vEff).get(sMe, dZERO) for p in vPayByItem.get(n["IITEMID"], [])), dZERO)
        return _rp(max(dZERO, dMine - dPaid))
    aOut = []
    for g in aGoals:
        def path(n):
            a = [n["VITEMNM"]]
            while n.get("IPARENTID") and n["IPARENTID"] in vById:
                n = vById[n["IPARENTID"]]
                a.insert(0, n["VITEMNM"])
            return " › ".join(a)

        def eff_split(n):
            while n:
                if n.get("VSPLIT"):
                    return n["VSPLIT"]
                n = vById.get(n.get("IPARENTID"))
            return None
        vDefault = {str(u["IUSERID"]): int(share_of(g, u["IUSERID"]) * 100)
                    for u in [pUser] + ([vPartner] if vPartner else [])} if g["VSCOPE"] == "JOINT" else None
        vHold = reserved_by_wallet(pDb, [w["IWALLETID"] for w in aMyW], g["IGOALID"]) if aMyW else {}
        vLast = pDb[sCOL_T].find_one({"IGOALID": g["IGOALID"], "IUSERID": pUser["IUSERID"], "VSOURCE": "MANUAL",
                                      "VSTATUS": "ACTIVE", "ICATID": {"$ne": None}}, {"ICATID": 1},
                                     sort=[("DTRANSDT", -1), ("ITRANSID", -1)])
        aOut.append({"GoalId": g["IGOALID"], "Name": g["VGOALNM"], "Scope": g["VSCOPE"],
                     "LastCatId": vLast["ICATID"] if vLast else None,  # kategori terakhir untuk goal ini (isi otomatis)
                     "Holdings": [{"WalletId": w["IWALLETID"], "Name": w["VWALLETNM"], "Amount": out(vHold[w["IWALLETID"]])}
                                  for w in aMyW if vHold.get(w["IWALLETID"], dZERO) > 0],
                     "Items": [{"ItemId": n["IITEMID"], "Kind": n["VKIND"], "Path": path(n),
                                "Split": eff_split(n) or vDefault,
                                "Suggest": out(n["MDEAL"] if n.get("MDEAL") is not None else n.get("MBUDGET")),
                                "Remaining": out(to_dec(n["MDEAL"] if n.get("MDEAL") is not None else n.get("MBUDGET"))
                                                 - vPaidBy.get(n["IITEMID"], dZERO)),
                                "MyRemaining": out(my_remaining(n, eff_split(n) or vDefault))}
                               for n in aAll if n["IGOALID"] == g["IGOALID"]]})
    return aOut
