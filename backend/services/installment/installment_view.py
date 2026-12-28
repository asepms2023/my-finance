# =========================
# INSTALLMENTS - tampilan: daftar tagihan per periode, daftar kontrak, detail jadwal, opsi form
# =========================
from datetime import date, timedelta

from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date
from services.period import period_service as prd
from services.transaction.txn_common import TxnError, partner_of, period_options
from services.wallet.wallet_service import wallet_balances
from services.installment.installment_common import (
    _golive,
    _next_unpaid_seq,
    conf_amount,
    debt_outstanding,
    debt_plan,
    interest_info,
    nDUE_SOON_DAYS,
    nMAX_TENOR,
    outstanding,
    sCOL_I,
    sCOL_P,
    sCOL_S,
    sCOL_W,
)
from services.installment.installment_contract import _has_real_activity


def _sched_row(pS: dict, pC: dict, pToday: date, pPays: list[dict], pMine: bool, pWallets: dict,
               pNextSeq: int | None = None) -> dict:
    dDue = wib_date(pS["DDUEDATE"])
    dLeft = outstanding(pS)
    bHist = pS.get("BHISTORIC") == "Y"
    bActive = pS["VSTATUS"] == "ACTIVE"
    return {
        "ScheduleId": pS["ISCHEDID"], "InstallmentId": pC["IINSTLID"], "Provider": pC["VPROVIDER"],
        "LiabType": pC["VLIABTYPE"], "Seq": pS["ISEQNO"], "Tenor": pC["ITENOR"], "Period": pS["VPERIODCD"],
        "DueDate": dDue.isoformat(), "Mode": pS["VMODE"], "BaseAmount": out(pS["MBASEAMT"]),
        "ConfirmedAmount": out(pS["MCONFAMT"]) if pS.get("MCONFAMT") is not None else None,
        "DiffAmount": out(pS["MDIFFAMT"]) if pS.get("MDIFFAMT") is not None else None,
        "AdjReason": pS.get("VADJRSN"), "ConfStatus": pS["VCONFSTAT"], "PayStatus": pS["VPAYSTAT"],
        "PaidAmount": out(pS.get("MPAIDAMT")), "Outstanding": out(dLeft), "Status": pS["VSTATUS"],
        "Historic": bHist, "Payoff": pS.get("BPAYOFF") == "Y", "PaidEarly": pS.get("BEARLYPAY") == "Y",
        "EarlyPaid": out(pS.get("MEARLYPAID")),
        "Overdue": bActive and pS["VPAYSTAT"] != "PAID" and dDue < pToday,
        "DueSoon": bActive and pS["VPAYSTAT"] != "PAID" and pToday <= dDue <= pToday + timedelta(days=nDUE_SOON_DAYS),
        "BlockedBy": pNextSeq if (bActive and not bHist and pS["VPAYSTAT"] != "PAID" and pNextSeq
                                  and pS["ISEQNO"] > pNextSeq) else None,
        "CanConfirm": pMine and bActive and not bHist and to_dec(pS.get("MPAIDAMT")) == 0
                      and not (pNextSeq and pS["ISEQNO"] > pNextSeq),
        "CanUnconfirm": pMine and bActive and not bHist and pS["VCONFSTAT"] == "CONFIRMED"
                        and pS["VPAYSTAT"] == "UNPAID" and to_dec(pS.get("MPAIDAMT")) == 0,
        "CanPay": pMine and bActive and not bHist and pS["VPAYSTAT"] != "PAID"
                  and (pS["VCONFSTAT"] == "CONFIRMED" or pS["VMODE"] == "FLAT")
                  and not (pNextSeq and pS["ISEQNO"] > pNextSeq),
        "Payments": [{"PaymentId": p["IPAYID"], "Date": wib_date(p["DPAYDATE"]).isoformat(),
                      "Amount": out(p["MPAYAMT"]), "Wallet": pWallets.get(p["IWALLETID"], {}).get("VWALLETNM"),
                      "Status": p["VSTATUS"], "VoidReason": p.get("VVOIDRSN"), "Note": p.get("VNOTE"),
                      "Early": p.get("BEARLY") == "Y", "Period": p.get("VPERIODCD"),
                      "CanVoid": pMine and p["VSTATUS"] == "VALID"} for p in pPays],
    }


def _owner(pDb, pUser: dict, pOwner: str) -> tuple[int, bool, dict | None]:
    vPartner = partner_of(pDb, pUser)
    if pOwner == "partner" and vPartner:
        return vPartner["IUSERID"], False, vPartner
    return pUser["IUSERID"], True, vPartner


def bills_view(pDb, pUser: dict, pOwner: str, pPeriod: str | None) -> dict:
    """Tagihan di periode terpilih + tagihan overdue dari periode sebelumnya."""
    iOwner, bMine, vPartner = _owner(pDb, pUser, pOwner)
    vCur = prd.current_period(pDb)
    pPeriod = pPeriod or vCur["VPERIODCD"]
    dToday = today_wib()
    vContracts = {v["IINSTLID"]: v for v in pDb[sCOL_I].find({"IUSERID": iOwner})}
    vFilter = {"IUSERID": iOwner, "VSTATUS": "ACTIVE", "BHISTORIC": {"$ne": "Y"}, "$or": [
        {"VPERIODCD": pPeriod},
        {"VPERIODCD": {"$lt": pPeriod}, "VPAYSTAT": {"$ne": "PAID"}},  # overdue dibawa ke depan
        {"ISCHEDID": {"$in": pDb[sCOL_P].distinct("ISCHEDID", {   # dibayar lebih awal di periode ini
            "IUSERID": iOwner, "VPERIODCD": pPeriod, "VSTATUS": "VALID", "BEARLY": "Y"})}},
    ]}
    aS = list(pDb[sCOL_S].find(vFilter).sort([("DDUEDATE", 1), ("ISCHEDID", 1)]))
    vPays = {}
    for p in pDb[sCOL_P].find({"ISCHEDID": {"$in": [v["ISCHEDID"] for v in aS]}}).sort("DPAYDATE", 1):
        vPays.setdefault(p["ISCHEDID"], []).append(p)
    vWallets = {v["IWALLETID"]: v for v in pDb[sCOL_W].find({"IUSERID": iOwner})}
    vNext = _next_unpaid_seq(pDb, list({v["IINSTLID"] for v in aS}))
    aRows = [_sched_row(v, vContracts[v["IINSTLID"]], dToday, vPays.get(v["ISCHEDID"], []), bMine, vWallets,
                        vNext.get(v["IINSTLID"]))
             for v in aS if v["IINSTLID"] in vContracts]
    aPeriods = period_options(pDb)
    vNext = pDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": prd.add_months(vCur["VPERIODCD"], 1)})
    if vNext and not any(p["Code"] == vNext["VPERIODCD"] for p in aPeriods):
        aPeriods.insert(0, {"Code": vNext["VPERIODCD"], "Label": vNext["VLABEL"], "IsCurrent": False,
                            "Status": vNext["VSTATUS"], "Start": wib_date(vNext["DSTART"]).isoformat(),
                            "End": wib_date(vNext["DEND"]).isoformat()})
    return {
        "Owner": "me" if bMine else "partner",
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "Period": pPeriod, "Periods": aPeriods,
        "Summary": {
            "DebtPlan": out(debt_plan(pDb, iOwner, pPeriod)),
            "DebtOutstanding": out(debt_outstanding(pDb, iOwner)),
            "Unpaid": out(sum((outstanding(v) for v in aS), dZERO)),
            "Overdue": sum(1 for r in aRows if r["Overdue"]),
            "DueSoon": sum(1 for r in aRows if r["DueSoon"]),
        },
        "Bills": aRows,
    }


def contracts_view(pDb, pUser: dict, pOwner: str, pIncludeClosed: bool) -> dict:
    iOwner, bMine, vPartner = _owner(pDb, pUser, pOwner)
    vFilter = {"IUSERID": iOwner}
    if not pIncludeClosed:
        vFilter["VSTATUS"] = "ACTIVE"
    aOut = []
    dToday = today_wib()
    vCards = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb[sCOL_W].find({"IUSERID": iOwner, "VWALLETTYP": "CREDIT"})}
    for vC in pDb[sCOL_I].find(vFilter).sort([("VSTATUS", 1), ("DSTART", 1)]):
        aS = list(pDb[sCOL_S].find({"IINSTLID": vC["IINSTLID"]}).sort("ISEQNO", 1))
        aActive = [v for v in aS if v["VSTATUS"] == "ACTIVE"]
        vNext = next((v for v in aActive if v["VPAYSTAT"] != "PAID"), None)
        aOut.append({
            "InstallmentId": vC["IINSTLID"], "Provider": vC["VPROVIDER"], "LiabType": vC["VLIABTYPE"],
            "BaseAmount": out(vC["MBASEAMT"]), "DefaultMode": vC["VDEFMODE"], "DueDay": vC["IDUEDAY"],
            "Tenor": vC["ITENOR"], "FirstDue": wib_date(vC["DSTART"]).isoformat(),
            "LastDue": wib_date(vC["DEND"]).isoformat(),
            "Principal": out(vC["MPRINCIPAL"]) if vC.get("MPRINCIPAL") is not None else None,
            "HistPaidCount": vC.get("IHISTPAID", 0),
            "HistPaidAmount": out(vC["MHISTPAID"]) if vC.get("MHISTPAID") is not None else None,
            "Note": vC.get("VNOTE"), "Status": vC["VSTATUS"],
            "CardWalletId": vC.get("ICARDWID"), "CardName": vCards.get(vC.get("ICARDWID")),
            "PaidCount": sum(1 for v in aActive if v["VPAYSTAT"] == "PAID"),
            "ActiveCount": len(aActive),
            "Outstanding": out(sum((outstanding(v) for v in aActive), dZERO)),
            "NextDue": wib_date(vNext["DDUEDATE"]).isoformat() if vNext else None,
            "NextAmount": out(conf_amount(vNext)) if vNext else None,
            "Overdue": sum(1 for v in aActive if v["VPAYSTAT"] != "PAID" and wib_date(v["DDUEDATE"]) < dToday),
            "Interest": interest_info(vC, aS),
            "Locked": _has_real_activity(pDb, vC["IINSTLID"]),
            "CanEdit": bMine and vC["VSTATUS"] == "ACTIVE",
        })
    return {"Owner": "me" if bMine else "partner",
            "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
            "Contracts": aOut}


def contract_detail(pDb, pUser: dict, pId: int) -> dict:
    vC = pDb[sCOL_I].find_one({"IINSTLID": pId})
    if not vC:
        raise TxnError(404, "Installment not found")
    bMine = vC["IUSERID"] == pUser["IUSERID"]
    aS = list(pDb[sCOL_S].find({"IINSTLID": pId}).sort("ISEQNO", 1))
    vPays = {}
    for p in pDb[sCOL_P].find({"ISCHEDID": {"$in": [v["ISCHEDID"] for v in aS]}}).sort("DPAYDATE", 1):
        vPays.setdefault(p["ISCHEDID"], []).append(p)
    vWallets = {v["IWALLETID"]: v for v in pDb[sCOL_W].find({"IUSERID": vC["IUSERID"]})}
    dToday = today_wib()
    iNext = _next_unpaid_seq(pDb, [pId]).get(pId)
    return {"Schedules": [_sched_row(v, vC, dToday, vPays.get(v["ISCHEDID"], []), bMine, vWallets, iNext)
                          for v in aS],
            "Interest": interest_info(vC, aS)}


def form_options(pDb, pUser: dict) -> dict:
    aW = list(pDb[sCOL_W].find({"IUSERID": pUser["IUSERID"], "VSTATUS": "ACTIVE",
                                "VWALLETTYP": {"$ne": "CREDIT"}}).sort("VWALLETNM", 1))
    vBal = wallet_balances(pDb, aW)
    dGoLive = _golive(pDb)
    aCards = pDb[sCOL_W].find({"IUSERID": pUser["IUSERID"], "VSTATUS": "ACTIVE", "VWALLETTYP": "CREDIT"}).sort("VWALLETNM", 1)
    return {
        "Cards": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"]} for v in aCards],
        "Wallets": [{"WalletId": v["IWALLETID"], "Name": v["VWALLETNM"], "Type": v["VWALLETTYP"],
                     "IsSavings": v.get("BSAVINGS") == "Y",
                     "Balance": out(vBal[v["IWALLETID"]])}
                    for v in aW],
        "Categories": [{"CategoryId": v["ICATID"], "Name": v["VCATNM"]}
                       for v in pDb["MYFFAFIN_MSTCATEGRS"].find({"VCATTYPE": "DEBT", "BACTIVE": "Y"})],
        "GoLive": dGoLive.isoformat() if dGoLive else None,
        "MaxTenor": nMAX_TENOR,
    }
