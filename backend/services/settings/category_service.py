# =========================
# KATEGORI (MYFFAFIN_MSTCATEGRS) - dipakai berdua, dikelola dari Users & Settings → Categories
# - Tambah kategori INCOME / EXPENSE, ganti nama, nonaktifkan / aktifkan lagi
# - Hapus hanya untuk kategori yang BELUM PERNAH dipakai di data mana pun (transaksi termasuk yang void, recurring,
#   split, cicilan, rencana anggaran, goal). Yang sudah dipakai cukup dinonaktifkan agar laporan lama utuh.
# - Kategori sistem dikunci: "Installment" (DEBT, dipakai Installments & Bills) dan "Bank Fee" (biaya transfer)
# - Kategori yang dipakai recurring aktif tidak bisa dinonaktifkan (konfirmasi recurring akan gagal)
# - Tanda (YES / kosong), diatur sekali:
#     BREGULAR (INCOME)  : penghasilan tetap. Dipakai Expected income, rata-rata Advisor, proyeksi.
#                          Kosong = hanya menambah cap di bulan diterima (THR, allowance, insentif).
#     BFIXED   (EXPENSE) : pengeluaran tetap. Tidak ikut dipotong saat "Fit to cap".
#     BREFUND  (INCOME)  : pengembalian (mis. Reimbursement): bukan pemasukan, mengurangi belanja kategori yang diganti.
#     BESSENTL (EXPENSE) : kebutuhan pokok, tetap dibayar walau penghasilan berhenti. Hanya untuk target dana darurat.
#                          Disimpan Y / N; bila belum pernah diatur dipakai bawaan menurut nama (aESSENTIAL_DEFAULT).
# =========================
import re

from core.audit import write_audit
from core.sequence import next_seq
from core.timeutil import now_utc
from services.transaction.txn_common import TxnError

sCOL = "MYFFAFIN_MSTCATEGRS"
aTYPES = ("EXPENSE", "INCOME")
aSYSTEM = {("Bank Fee", "EXPENSE")}
vFLAGS = {"regular": ("BREGULAR", "INCOME"), "fixed": ("BFIXED", "EXPENSE"), "refund": ("BREFUND", "INCOME"),
          "essential": ("BESSENTL", "EXPENSE")}
aESSENTIAL_DEFAULT = {"food & dining", "groceries", "transportation", "bills & utilities", "health", "household",
                      "bank fee"}


def is_essential(pCat: dict) -> bool:
    if pCat.get("VCATTYPE") != "EXPENSE":
        return False
    if pCat.get("BESSENTL") in ("Y", "N"):
        return pCat["BESSENTL"] == "Y"
    return pCat.get("VCATNM", "").strip().lower() in aESSENTIAL_DEFAULT


def essential_ids(pDb) -> set:
    return {c["ICATID"] for c in pDb[sCOL].find({"VCATTYPE": "EXPENSE"}, {"ICATID": 1, "VCATNM": 1, "VCATTYPE": 1,
                                                                      "BESSENTL": 1}) if is_essential(c)}


def _locked(pCat: dict) -> bool:
    return pCat["VCATTYPE"] == "DEBT" or (pCat["VCATNM"], pCat["VCATTYPE"]) in aSYSTEM


def _clean_name(pName) -> str:
    sName = " ".join(str(pName or "").split())
    if not 2 <= len(sName) <= 40:
        raise TxnError(422, "Category name must be 2-40 characters")
    if re.search(r"[%*/\\<>;'\"]", sName):
        raise TxnError(422, "Category name cannot contain % * / \\ < > ; ' \"")
    return sName


def _assert_unique(pDb, pName: str, pType: str, pExceptId: int | None = None) -> None:
    vRx = {"$regex": f"^{re.escape(pName)}$", "$options": "i"}
    vSame = pDb[sCOL].find_one({"VCATNM": vRx, "VCATTYPE": pType, "ICATID": {"$ne": pExceptId}})
    if vSame:
        raise TxnError(409, f"Category '{vSame['VCATNM']}' already exists")


def _usage(pDb) -> dict:
    vOut = {}
    for v in pDb["MYFFAFIN_TXNTRANS"].aggregate([{"$match": {"VSTATUS": "ACTIVE"}},
                                                 {"$group": {"_id": "$ICATID", "n": {"$sum": 1}}}]):
        vOut[v["_id"]] = v["n"]
    return vOut


# Koleksi yang menyimpan ICATID (top-level); rencana anggaran menyimpan di ABUDGETS.ICATID
aREF_COLS = ("MYFFAFIN_TXNTRANS", "MYFFAFIN_MSTRECURS", "MYFFAFIN_TXNRECURS", "MYFFAFIN_TXNSPLITS",
             "MYFFAFIN_TXNSCHEDS", "MYFFAFIN_MSTINSTALLS", "MYFFAFIN_TXNGOALTRXS", "MYFFAFIN_TXNPAYMENTS",
             "MYFFAFIN_MSTGOALITEMS", "MYFFAFIN_TXNGOALAGENDA")


def used_ids(pDb) -> set:
    """Semua ICATID yang pernah dipakai di data mana pun (status apa pun)."""
    aIds = set()
    for sName in aREF_COLS:
        aIds.update(x for x in pDb[sName].distinct("ICATID") if x is not None)
    aIds.update(x for x in pDb["MYFFAFIN_TXNPLANS"].distinct("ABUDGETS.ICATID") if x is not None)
    return aIds


def list_view(pDb) -> dict:
    vUse = _usage(pDb)
    aEver = used_ids(pDb)
    vRecur = {}
    for r in pDb["MYFFAFIN_MSTRECURS"].find({"BACTIVE": "Y"}, {"ICATID": 1}):
        vRecur[r.get("ICATID")] = vRecur.get(r.get("ICATID"), 0) + 1
    aRows = [{"CategoryId": c["ICATID"], "Name": c["VCATNM"], "Type": c["VCATTYPE"],
              "Active": c.get("BACTIVE") == "Y", "Used": vUse.get(c["ICATID"], 0),
              "Recurring": vRecur.get(c["ICATID"], 0), "Locked": _locked(c),
              "Regular": c.get("BREGULAR") == "Y", "Fixed": c.get("BFIXED") == "Y", "Refund": c.get("BREFUND") == "Y",
              "Essential": is_essential(c),
              "CanDelete": not _locked(c) and c["ICATID"] not in aEver}
             for c in pDb[sCOL].find({"VCATTYPE": {"$in": list(aTYPES)}}).sort([("VCATNM", 1)])]
    return {"Expense": [r for r in aRows if r["Type"] == "EXPENSE"],
            "Income": [r for r in aRows if r["Type"] == "INCOME"]}


def create(pDb, pUser: dict, pName, pType) -> dict:
    sType = str(pType or "").upper()
    if sType not in aTYPES:
        raise TxnError(422, "Type must be EXPENSE or INCOME")
    sName = _clean_name(pName)
    _assert_unique(pDb, sName, sType)
    dNow = now_utc()
    iId = next_seq(pDb, "SE_MSTCATEGRS")
    pDb[sCOL].insert_one({"ICATID": iId, "VCATNM": sName, "VCATTYPE": sType, "BACTIVE": "Y",
                          "DCREATED": dNow, "DUPDATED": dNow})
    write_audit(pDb, pUser["IUSERID"], "CATEGORY_CREATED", "CATEGORY", iId, {"Name": sName, "Type": sType})
    return {"CategoryId": iId}


def _get(pDb, pId: int) -> dict:
    vC = pDb[sCOL].find_one({"ICATID": pId})
    if not vC:
        raise TxnError(404, "Category not found")
    if _locked(vC):
        raise TxnError(409, f"'{vC['VCATNM']}' is used by the system and cannot be changed")
    return vC


def rename(pDb, pUser: dict, pId: int, pName) -> None:
    vC = _get(pDb, pId)
    sName = _clean_name(pName)
    if sName == vC["VCATNM"]:
        return
    _assert_unique(pDb, sName, vC["VCATTYPE"], pId)
    vSet = {"VCATNM": sName, "DUPDATED": now_utc()}
    # tanda Kebutuhan pokok bawaan ditentukan dari nama (aESSENTIAL_DEFAULT): simpan dulu nilainya supaya
    # mengganti nama (mis. "Food & Dining" -> "Makan") tidak diam-diam menghapusnya dari dana darurat
    if vC.get("VCATTYPE") == "EXPENSE" and vC.get("BESSENTL") not in ("Y", "N"):
        vSet["BESSENTL"] = "Y" if is_essential(vC) else "N"
    pDb[sCOL].update_one({"ICATID": pId}, {"$set": vSet})
    write_audit(pDb, pUser["IUSERID"], "CATEGORY_RENAMED", "CATEGORY", pId, {"From": vC["VCATNM"], "To": sName})


def set_active(pDb, pUser: dict, pId: int, pActive: bool) -> None:
    vC = _get(pDb, pId)
    if not pActive:
        nRecur = pDb["MYFFAFIN_MSTRECURS"].count_documents({"ICATID": pId, "BACTIVE": "Y"})
        if nRecur:
            raise TxnError(409, f"'{vC['VCATNM']}' is used by {nRecur} active recurring item(s). Change them first.")
        nLeft = pDb[sCOL].count_documents({"VCATTYPE": vC["VCATTYPE"], "BACTIVE": "Y", "ICATID": {"$ne": pId}})
        if nLeft == 0:
            raise TxnError(409, "Keep at least one active category of this type")
    pDb[sCOL].update_one({"ICATID": pId}, {"$set": {"BACTIVE": "Y" if pActive else "N", "DUPDATED": now_utc()}})
    write_audit(pDb, pUser["IUSERID"], "CATEGORY_ACTIVATED" if pActive else "CATEGORY_DEACTIVATED", "CATEGORY", pId,
                {"Name": vC["VCATNM"]})


def delete(pDb, pUser: dict, pId: int) -> None:
    vC = _get(pDb, pId)
    if pId in used_ids(pDb):
        raise TxnError(409, f"'{vC['VCATNM']}' has been used, so it can only be deactivated")
    if vC.get("BACTIVE") == "Y":
        nLeft = pDb[sCOL].count_documents({"VCATTYPE": vC["VCATTYPE"], "BACTIVE": "Y", "ICATID": {"$ne": pId}})
        if nLeft == 0:
            raise TxnError(409, "Keep at least one active category of this type")
    pDb[sCOL].delete_one({"ICATID": pId})
    write_audit(pDb, pUser["IUSERID"], "CATEGORY_DELETED", "CATEGORY", pId, {"Name": vC["VCATNM"]})


def set_flag(pDb, pUser: dict, pId: int, pFlag: str, pValue: bool) -> None:
    """Regular (INCOME) / Fixed (EXPENSE). Boleh juga untuk kategori sistem (Bank Fee) karena tidak mengubah nama/tipe."""
    if pFlag not in vFLAGS:
        raise TxnError(422, "Flag must be regular, fixed, refund or essential")
    sField, sType = vFLAGS[pFlag]
    vC = pDb[sCOL].find_one({"ICATID": pId})
    if not vC:
        raise TxnError(404, "Category not found")
    if vC["VCATTYPE"] != sType:
        raise TxnError(422, f"{pFlag.capitalize()} is only for {sType.lower()} categories")
    vSet = {sField: "Y" if pValue else ("N" if pFlag == "essential" else None), "DUPDATED": now_utc()}
    if pValue and pFlag == "refund":
        vSet["BREGULAR"] = None  # pengembalian bukan pemasukan, jadi tidak mungkin pemasukan tetap
    elif pValue and pFlag == "regular":
        vSet["BREFUND"] = None
    pDb[sCOL].update_one({"ICATID": pId}, {"$set": vSet})
    write_audit(pDb, pUser["IUSERID"], "CATEGORY_FLAG", "CATEGORY", pId,
                {"Name": vC["VCATNM"], "Flag": pFlag, "Value": bool(pValue)})


def flagged_ids(pDb, pFlag: str) -> set:
    """ICATID dengan tanda Regular / Fixed = YES."""
    sField = vFLAGS[pFlag][0]
    return {c["ICATID"] for c in pDb[sCOL].find({sField: "Y"}, {"ICATID": 1})}
