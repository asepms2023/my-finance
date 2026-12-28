# =========================
# GOAL ITEMS - pohon pos > kelompok > item (tampilan Anggaran) & pilihan item di form transaksi
# Dipecah dari goal_items.py (< 350 baris per file)
# =========================
from decimal import Decimal
from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date
from services.goal.goal_service import sCOL_G, sCOL_X, share_of
from services.transaction.txn_common import TxnError, partner_of
from services.goal.goal_items import sCOL_I, sCOL_S, sCOL_T
from services.goal.goal_items_terms import calc_terms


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
