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
from decimal import Decimal

from core.audit import write_audit
from core.money import MoneyError, dZERO, parse_amount, to_d128, to_dec
from core.reqcache import cached
from core.sequence import next_seq
from core.timeutil import now_utc
from services.goal.goal_service import assert_can_edit, sCOL_G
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


# dipindah ke goal_items_tree.py (file dipecah < 350 baris); diimpor balik agar pemanggil lama tetap jalan
from services.goal.goal_items_tree import _attrib, _payments, _rp, calc_terms, options, tree  # noqa: E402,F401


# dipindah ke goal_items_terms.py (file dipecah < 350 baris); diimpor balik agar pemanggil lama tetap jalan
from services.goal.goal_items_terms import nMAX_TERMS, set_terms  # noqa: E402,F401


# dipindah ke goal_items_link.py (file dipecah < 350 baris); diimpor balik agar pemanggil lama tetap jalan
from services.goal.goal_items_link import candidates, check_link, link, unlink  # noqa: E402,F401
