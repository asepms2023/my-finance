# =========================
# GOAL ITEMS - tautkan / lepas transaksi lama ke item goal
# Dipecah dari goal_items.py (< 350 baris per file)
# =========================
from core.audit import write_audit
from core.money import out
from core.timeutil import now_utc, wib_date
from services.transaction.txn_common import TxnError, partner_of
from services.goal.goal_items import _goal, _node, sCOL_S, sCOL_T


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
