# =========================
# SALDO DOMPET PER TANGGAL (akhir hari dDate, WIB) - Formula A dengan batas tanggal
# Dipakai Overview untuk membandingkan "Total Kita" pada titik yang sama di periode lalu / kemarin / 7 hari lalu.
# Saldo awal dompet dihitung jika dompet sudah dibuka pada tanggal itu.
# =========================
from datetime import date

from core.money import dZERO, to_dec
from core.timeutil import wib_date, wib_end_exclusive
from services.wallet.wallet_service import aWALLET_EXPENSE


def init_date(pDb, pWallet: dict) -> date:
    """Tanggal saldo awal dompet dianggap ada. Dompet yang didaftarkan SESUDAH go-live dianggap sudah ada sejak
    go-live: mendaftarkan rekening lama bukan berarti mendapat uang baru (uang baru dicatat sebagai Pemasukan)."""
    from services.period.period_core import get_global_config  # hindari import melingkar
    dOpen = wib_date(pWallet["DOPENDATE"])
    vGoLive = get_global_config(pDb).get("DGOLIVE")
    return min(dOpen, wib_date(vGoLive)) if vGoLive else dOpen


def balances_on(pDb, aWallets: list[dict], dDate: date) -> dict:
    aIds = [v["IWALLETID"] for v in aWallets]
    vBal = {v["IWALLETID"]: (to_dec(v.get("MINITBAL")) if init_date(pDb, v) <= dDate else dZERO)
            for v in aWallets}
    if not aIds:
        return vBal
    dEnd = wib_end_exclusive(dDate)

    def add(iId, dAmt):
        if iId in vBal:
            vBal[iId] += dAmt

    for v in pDb["MYFFAFIN_TXNTRANS"].aggregate([
        {"$match": {"IWALLETID": {"$in": aIds}, "VSTATUS": "ACTIVE", "DTRANSDT": {"$lt": dEnd}}},
        {"$group": {"_id": {"w": "$IWALLETID", "t": "$VTRANSTYPE", "s": "$VSOURCE"}, "n": {"$sum": "$MAMOUNT"}}},
    ]):
        k, dAmt = v["_id"], to_dec(v["n"])
        if k["t"] == "INCOME":
            add(k["w"], dAmt)
        elif (k["t"] == "EXPENSE" and k.get("s") in aWALLET_EXPENSE) or k["t"] == "ADVANCE":
            add(k["w"], -dAmt)
    for v in pDb["MYFFAFIN_TXNTRANSFRS"].find(
            {"VSTATUS": "ACTIVE", "DTRFDT": {"$lt": dEnd},
             "$or": [{"ITOWLT": {"$in": aIds}}, {"IFROMWLT": {"$in": aIds}}]},
            {"ITOWLT": 1, "IFROMWLT": 1, "MAMOUNT": 1}):
        add(v.get("ITOWLT"), to_dec(v["MAMOUNT"]))
        add(v.get("IFROMWLT"), -to_dec(v["MAMOUNT"]))
    for v in pDb["MYFFAFIN_TXNPAYMENTS"].find(
            {"IWALLETID": {"$in": aIds}, "VSTATUS": "VALID", "DPAYDATE": {"$lt": dEnd}}, {"IWALLETID": 1, "MPAYAMT": 1}):
        add(v["IWALLETID"], -to_dec(v["MPAYAMT"]))
    for v in pDb["MYFFAFIN_TXNGOALTRXS"].find(
            {"VSTATUS": "ACTIVE", "DTRXDATE": {"$lt": dEnd},
             "$or": [{"IWALLETID": {"$in": aIds}}, {"IHOLDWLT": {"$in": aIds}}]},
            {"IWALLETID": 1, "IHOLDWLT": 1, "VDIRECTION": 1, "MAMOUNT": 1, "BHISTORIC": 1, "VOUTMODE": 1}):
        dAmt = to_dec(v["MAMOUNT"])
        bHist = v.get("BHISTORIC") == "Y"
        if v["VDIRECTION"] == "IN":
            if not bHist:
                add(v.get("IWALLETID"), -dAmt)
                add(v.get("IHOLDWLT"), dAmt)
        else:
            if v.get("VOUTMODE") == "MOVE":
                add(v.get("IHOLDWLT"), -dAmt)
            if not bHist:
                add(v.get("IWALLETID"), dAmt)
    return vBal


def totals_on(pDb, pUserIds: list[int], aDates: list[date]) -> dict:
    """Total uang (tanpa kartu kredit) per user untuk BEBERAPA tanggal sekaligus: {(user, tanggal): total}.
    Dokumen dibaca sekali saja (4 query), lalu dijumlahkan per tanggal; jauh lebih cepat daripada total_on berulang."""
    aW = [w for w in pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": {"$in": pUserIds}, "VSTATUS": "ACTIVE"})
          if w["VWALLETTYP"] != "CREDIT"]
    vOwner = {w["IWALLETID"]: w["IUSERID"] for w in aW}
    aIds = list(vOwner)
    aDates = sorted(set(aDates))
    vOut = {(u, d): dZERO for u in pUserIds for d in aDates}
    if not aIds or not aDates:
        return vOut
    dLast = wib_end_exclusive(aDates[-1])
    aMoves = []  # (tanggal, dompet, nominal bertanda)
    for w in aW:
        aMoves.append((init_date(pDb, w), w["IWALLETID"], to_dec(w.get("MINITBAL"))))
    for v in pDb["MYFFAFIN_TXNTRANS"].find({"IWALLETID": {"$in": aIds}, "VSTATUS": "ACTIVE", "DTRANSDT": {"$lt": dLast}},
                                           {"IWALLETID": 1, "VTRANSTYPE": 1, "VSOURCE": 1, "MAMOUNT": 1, "DTRANSDT": 1}):
        if v["VTRANSTYPE"] == "INCOME":
            dSign = 1
        elif (v["VTRANSTYPE"] == "EXPENSE" and v.get("VSOURCE") in aWALLET_EXPENSE) or v["VTRANSTYPE"] == "ADVANCE":
            dSign = -1
        else:
            continue
        aMoves.append((wib_date(v["DTRANSDT"]), v["IWALLETID"], dSign * to_dec(v["MAMOUNT"])))
    for v in pDb["MYFFAFIN_TXNTRANSFRS"].find(
            {"VSTATUS": "ACTIVE", "DTRFDT": {"$lt": dLast}, "$or": [{"ITOWLT": {"$in": aIds}}, {"IFROMWLT": {"$in": aIds}}]},
            {"ITOWLT": 1, "IFROMWLT": 1, "MAMOUNT": 1, "DTRFDT": 1}):
        dD = wib_date(v["DTRFDT"])
        aMoves.append((dD, v.get("ITOWLT"), to_dec(v["MAMOUNT"])))
        aMoves.append((dD, v.get("IFROMWLT"), -to_dec(v["MAMOUNT"])))
    for v in pDb["MYFFAFIN_TXNPAYMENTS"].find({"IWALLETID": {"$in": aIds}, "VSTATUS": "VALID", "DPAYDATE": {"$lt": dLast}},
                                             {"IWALLETID": 1, "MPAYAMT": 1, "DPAYDATE": 1}):
        aMoves.append((wib_date(v["DPAYDATE"]), v["IWALLETID"], -to_dec(v["MPAYAMT"])))
    for v in pDb["MYFFAFIN_TXNGOALTRXS"].find(
            {"VSTATUS": "ACTIVE", "DTRXDATE": {"$lt": dLast}, "$or": [{"IWALLETID": {"$in": aIds}}, {"IHOLDWLT": {"$in": aIds}}]},
            {"IWALLETID": 1, "IHOLDWLT": 1, "VDIRECTION": 1, "MAMOUNT": 1, "BHISTORIC": 1, "VOUTMODE": 1, "DTRXDATE": 1}):
        dD, dAmt, bHist = wib_date(v["DTRXDATE"]), to_dec(v["MAMOUNT"]), v.get("BHISTORIC") == "Y"
        if v["VDIRECTION"] == "IN":
            if not bHist:
                aMoves += [(dD, v.get("IWALLETID"), -dAmt), (dD, v.get("IHOLDWLT"), dAmt)]
        else:
            if v.get("VOUTMODE") == "MOVE":
                aMoves.append((dD, v.get("IHOLDWLT"), -dAmt))
            if not bHist:
                aMoves.append((dD, v.get("IWALLETID"), dAmt))
    for dD, iW, dAmt in aMoves:
        iUser = vOwner.get(iW)
        if iUser is None:
            continue
        for dAt in aDates:
            if dD <= dAt:
                vOut[(iUser, dAt)] += dAmt
    return vOut


def total_on(pDb, pUserIds: list[int], dDate: date) -> object:
    """Total uang (tunai + bank / e-wallet, tanpa kartu kredit) para user pada akhir hari dDate."""
    aW = list(pDb["MYFFAFIN_MSTWALLETS"].find({"IUSERID": {"$in": pUserIds}, "VSTATUS": "ACTIVE"}))
    vBal = balances_on(pDb, aW, dDate)
    return sum((vBal[w["IWALLETID"]] for w in aW if w["VWALLETTYP"] != "CREDIT"), dZERO)
