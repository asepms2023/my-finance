# =========================
# TRANSAKSI - daftar Income & Expense per periode (ringkasan, filter, rincian)
# Dipecah dari transaction_service.py (< 350 baris per file)
# =========================
from core.money import dZERO, out, to_dec
from core.timeutil import today_wib, wib_date
from services.transaction.txn_common import partner_of, period_options, recording_starts
from services.period import period_service as prd
from services.transaction import transfer_service as trf
from services.transaction.transaction_service import sCOL, sCOL_C, sCOL_W


# =========================
# DAFTAR
# =========================
def list_view(vDb, vUser: dict, sOwner: str, sPeriod: str | None, sType: str | None,
              bIncludeVoid: bool) -> dict:
    aPeriods = period_options(vDb)
    if not sPeriod:
        sPeriod = next((v["Code"] for v in aPeriods if v["IsCurrent"]), aPeriods[0]["Code"] if aPeriods else None)
    vPartner = partner_of(vDb, vUser)
    iOwner = vPartner["IUSERID"] if sOwner == "partner" and vPartner else vUser["IUSERID"]
    bMine = iOwner == vUser["IUSERID"]

    vFilter = {"IUSERID": iOwner, "VPERIODCD": sPeriod}
    if not bIncludeVoid:
        vFilter["VSTATUS"] = "ACTIVE"
    if sType in ("INCOME", "EXPENSE"):
        vFilter["VTRANSTYPE"] = sType
    elif sType == "SPLIT":  # semua transaksi dari split bill (porsi sendiri & talangan)
        vFilter["VSOURCE"] = "SPLIT"

    vWallets = {v["IWALLETID"]: v for v in vDb[sCOL_W].find({"IUSERID": iOwner})}
    vCats = {v["ICATID"]: v for v in vDb[sCOL_C].find()}
    aDocs = [] if sType == "TRANSFER" else list(vDb[sCOL].find(vFilter).sort([("DTRANSDT", -1), ("ITRANSID", -1)]))

    # Expense cicilan tidak memakai dompet (BRD 4.3); tampilkan status pembayarannya
    aSchedIds = [v["ISCHEDID"] for v in aDocs if v.get("VSOURCE") in ("INSTALLMENT", "INSTALLPAY") and v.get("ISCHEDID")]
    vPaid, vScheds = {}, {}
    if aSchedIds:
        for p in vDb["MYFFAFIN_TXNPAYMENTS"].find({"ISCHEDID": {"$in": aSchedIds}, "VSTATUS": "VALID"}):
            vPaid.setdefault(p["ISCHEDID"], []).append(p)
        vScheds = {v["ISCHEDID"]: v for v in vDb["MYFFAFIN_TXNSCHEDS"].find({"ISCHEDID": {"$in": aSchedIds}})}

    def pay_label(v: dict) -> str:
        if v.get("VSOURCE") == "INSTALLPAY":  # bagian yang dibayar lebih awal: 1 pembayaran
            p = next((x for x in vPaid.get(v.get("ISCHEDID"), []) if x["IPAYID"] == v.get("IPAYID")), None)
            return f"Paid from {vWallets.get(p['IWALLETID'], {}).get('VWALLETNM', '?')}" if p else "Paid"
        aP = [x for x in vPaid.get(v.get("ISCHEDID"), []) if x.get("BEARLY") != "Y"]
        if not aP:
            return "Not paid yet"
        sW = ", ".join(sorted({vWallets.get(p["IWALLETID"], {}).get("VWALLETNM", "?") for p in aP}))
        vS = vScheds.get(v["ISCHEDID"], {})
        if vS.get("VPAYSTAT") == "PAID":
            return f"Paid from {sW}"
        dSum = sum((to_dec(p["MPAYAMT"]) for p in aP), dZERO)
        sRp = f"{out(dSum):,}".replace(",", ".")
        return f"Partly paid (Rp {sRp} from {sW})"

    # Tautan ke modul asal transaksi yang terkunci
    def lookup(sColl: str, sKey: str, sVal: str) -> dict:
        aIds = [v[sKey] for v in aDocs if v.get(sKey)]
        if not aIds:  # tidak ada transaksi dari modul itu: lewati query
            return {}
        return {x[sKey]: x[sVal] for x in vDb[sColl].find({sKey: {"$in": aIds}}, {sKey: 1, sVal: 1})}

    vTrf = lookup("MYFFAFIN_TXNTRANSFRS", "ITRFID", "VPERIODCD")
    vGoalOf = lookup("MYFFAFIN_TXNGOALTRXS", "IGLTRXID", "IGOALID")
    vRecOf = lookup("MYFFAFIN_TXNRECURS", "IRECITID", "IRECURID")
    vSplitBy = lookup("MYFFAFIN_TXNSPLITS", "ISPLITID", "ICREATORID")
    vNameOf = {u["IUSERID"]: u.get("VDISPNAME") or u["VUSERNAME"] for u in (vUser, vPartner) if u}

    def link(v: dict) -> dict | None:
        sSrc = v.get("VSOURCE")
        if sSrc in ("INSTALLMENT", "INSTALLPAY") and v.get("ISCHEDID") in vScheds:
            vS = vScheds[v["ISCHEDID"]]
            return {"Path": f"/installments?period={vS['VPERIODCD']}&focus=sched-{vS['ISCHEDID']}", "Label": "Open bill"}
        if sSrc == "TRFFEE" and v.get("ITRFID") in vTrf:
            return {"Path": f"/transfers?period={vTrf[v['ITRFID']]}&focus=trf-{v['ITRFID']}", "Label": "Open transfer"}
        if sSrc == "GOALSPEND" and v.get("IGLTRXID") in vGoalOf:
            return {"Path": f"/savings?focus=goal-{vGoalOf[v['IGLTRXID']]}", "Label": "Open goal"}
        if sSrc == "SPLIT" and v.get("ISPLITID"):
            return {"Path": f"/transactions?splits=1&focus=split-{v['ISPLITID']}", "Label": "Open split bill"}
        if sSrc == "RECUR" and v.get("IRECITID") in vRecOf:
            return {"Path": f"/transactions?recurring=1&focus=recur-{vRecOf[v['IRECITID']]}", "Label": "Open recurring"}
        return None

    # Transaksi yang tertaut ke pos / item goal: tautan balik ke detail goal (item tersorot)
    aGids = list({v["IGOALID"] for v in aDocs if v.get("IGITEMID") and v.get("IGOALID")})
    vGoalNm, vGItems = {}, {}
    if aGids:
        vGoalNm = {g["IGOALID"]: g["VGOALNM"] for g in vDb["MYFFAFIN_MSTGOALS"].find({"IGOALID": {"$in": aGids}}, {"IGOALID": 1, "VGOALNM": 1})}
        vGItems = {n["IITEMID"]: n for n in vDb["MYFFAFIN_MSTGOALITEMS"].find(
            {"IGOALID": {"$in": aGids}}, {"IITEMID": 1, "IPARENTID": 1, "VITEMNM": 1})}

    def goal_link(v: dict) -> dict | None:
        iItem = v.get("IGITEMID")
        if not iItem or iItem not in vGItems:
            return None
        aPath, n = [], vGItems[iItem]
        while n:
            aPath.insert(0, n["VITEMNM"])
            n = vGItems.get(n.get("IPARENTID"))
        return {"Path": f"/savings/{v['IGOALID']}?focus=item-{iItem}",
                "Label": " › ".join([vGoalNm.get(v["IGOALID"], "Goal")] + aPath)}

    aItems = []
    for v in aDocs:
        aItems.append({
            "TransId": v["ITRANSID"], "Date": wib_date(v["DTRANSDT"]).isoformat(), "Type": v["VTRANSTYPE"],
            "Amount": out(v["MAMOUNT"]), "WalletId": v.get("IWALLETID"),
            "Wallet": vWallets[v["IWALLETID"]]["VWALLETNM"] if v.get("IWALLETID") in vWallets
            else (pay_label(v) if v.get("VSOURCE") in ("INSTALLMENT", "INSTALLPAY")
                  else (f"Paid by {vNameOf.get(vSplitBy.get(v.get('ISPLITID')), 'partner')}"
                        if v.get("VSOURCE") == "SPLIT" else None)),
            "CategoryId": v.get("ICATID"),
            "Category": (f"Paid for {vNameOf.get(vPartner['IUSERID']) if vPartner else 'partner'}"
                         if v["VTRANSTYPE"] == "ADVANCE"
                         else (vCats[v["ICATID"]]["VCATNM"] if v.get("ICATID") in vCats else None)),
            "Note": v.get("VNOTE"), "Source": v.get("VSOURCE"), "Status": v["VSTATUS"],
            "OneOff": v.get("BONEOFF") == "Y", "RefCategoryId": v.get("ICATREF"), "GoalItemId": v.get("IGITEMID"), "GoalId": v.get("IGOALID"),
            "VoidReason": v.get("VVOIDRSN"),
            "CanEdit": bMine and v.get("VSOURCE") == "MANUAL" and v["VSTATUS"] == "ACTIVE",
            "Link": link(v),
            "GoalLink": goal_link(v),
        })

    # Transfer dengan pasangan: tampil di daftar, tidak dihitung sebagai income/expense
    aTrf, vTrfSum = trf.partner_rows(vDb, iOwner, sPeriod, bIncludeVoid, vWallets,
                                                 {u["IUSERID"]: u.get("VDISPNAME") or u["VUSERNAME"]
                                                  for u in (vUser, vPartner) if u}) if sPeriod else ([], {})
    dSent, dRecv = vTrfSum.get("Sent", dZERO), vTrfSum.get("Received", dZERO)
    dSettleIn = vTrfSum.get("SettledIn", dZERO)
    dSettleOut = vTrfSum.get("SettledOut", dZERO)  # saya melunasi split bill ke pasangan: uang keluar
    if sType in (None, "", "TRANSFER", "SPLIT"):
        if sType == "TRANSFER":
            aTrf = [v for v in aTrf if v["Source"] == "PARTNERTRF"]
        elif sType == "SPLIT":
            aTrf = [v for v in aTrf if v["Source"] == "SETTLE"]  # pelunasan split bill
        aItems = sorted(aItems + aTrf, key=lambda x: x["Date"], reverse=True)

    # Ringkasan periode (aktif saja): Income, Routine Expense, Debt Expense
    dIncome = dRoutine = dDebt = dSavings = dAdvance = dByPartner = dRefund = dZERO
    from services.budget.plan_metrics import refund_ids  # hindari import melingkar
    vRefundCats = refund_ids(vDb)
    for v in vDb[sCOL].find({"IUSERID": iOwner, "VPERIODCD": sPeriod, "VSTATUS": "ACTIVE"}):
        dAmt = to_dec(v["MAMOUNT"])
        if v["VTRANSTYPE"] == "INCOME" and v.get("ICATID") in vRefundCats:
            dRefund += dAmt  # pengembalian: mengurangi belanja, bukan pemasukan
            dRoutine -= dAmt
        elif v["VTRANSTYPE"] == "INCOME":
            dIncome += dAmt
        elif v["VTRANSTYPE"] == "EXPENSE":
            if v.get("VSOURCE") in ("INSTALLMENT", "INSTALLPAY"):
                dDebt += dAmt
            elif v.get("VSOURCE") == "GOALSPEND":
                dSavings += dAmt  # dibelanjakan dari tabungan: tidak memotong Expense Cap
            else:
                dRoutine += dAmt
                if v.get("VSOURCE") == "SPLIT" and not v.get("IWALLETID"):
                    dByPartner += dAmt  # bagian saya yang dibayar pasangan dulu: belanja, tapi belum keluar dompet
        elif v["VTRANSTYPE"] == "ADVANCE":
            dAdvance += dAmt  # talangan split bill untuk pasangan: uang keluar, bukan expense

    vPeriodDoc = vDb[prd.sCOL_PERIODS].find_one({"VPERIODCD": sPeriod}) if sPeriod else None
    bWritable = False
    if bMine and vPeriodDoc:
        try:
            prd.assert_date_writable(vDb, wib_date(vPeriodDoc["DEND"]))
            bWritable = True
        except prd.PeriodError:
            bWritable = False

    return {
        "Owner": "me" if bMine else "partner",
        "PartnerName": (vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]) if vPartner else None,
        "Period": sPeriod,
        "PeriodInfo": {"Start": wib_date(vPeriodDoc["DSTART"]).isoformat(), "End": wib_date(vPeriodDoc["DEND"]).isoformat(),
                       "Status": vPeriodDoc["VSTATUS"], "Label": vPeriodDoc["VLABEL"]} if vPeriodDoc else None,
        "Periods": aPeriods,
        "Summary": {"Income": out(dIncome), "Refund": out(dRefund), "RoutineExpense": out(dRoutine), "DebtExpense": out(dDebt),
                    "FromSavings": out(dSavings), "TotalExpense": out(dRoutine + dDebt + dSavings), "Net": out(dIncome - dRoutine - dDebt - dSavings),
                    # Tampilan personal: kiriman ke pasangan = uang keluar, terimaan = uang masuk
                    # Talangan split bill keluar, pelunasannya masuk kembali
                    "SentToPartner": out(dSent), "ReceivedFromPartner": out(dRecv),
                    # Money in / out / Left over = uang yang benar-benar masuk / keluar dompet (arus kas).
                    # Split bill: talangan & pelunasan ikut dihitung; bagian saya yang dibayar pasangan dulu belum
                    # keluar dompet (keluar saat saya melunasinya).
                    "PaidForPartner": out(dAdvance), "PaidBack": out(dSettleIn), "PaidBackOut": out(dSettleOut),
                    "RoutineFromWallets": out(dRoutine - dByPartner), "SharePaidByPartner": out(dByPartner),
                    "MoneyIn": out(dIncome + dRecv + dSettleIn),
                    "MoneyOut": out(dRoutine - dByPartner + dDebt + dSavings + dSent + dAdvance + dSettleOut),
                    "AfterTransfers": out(dIncome + dRecv + dSettleIn - (dRoutine - dByPartner) - dDebt - dSavings
                                          - dSent - dAdvance - dSettleOut),
                    # Selisih Left over dengan "net" Overview (penghasilan − pengeluaran): hanya karena split bill
                    "SplitNet": out(dSettleIn - dSettleOut - dAdvance + dByPartner)},
        "Items": aItems,
        "StartsOn": recording_starts(vDb),
        "CanAdd": bWritable and not recording_starts(vDb)
        and bool(vPeriodDoc and wib_date(vPeriodDoc["DSTART"]) <= today_wib()),
    }
