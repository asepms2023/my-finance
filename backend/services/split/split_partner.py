# =========================
# SPLIT BILL - sisi pasangan (Confirm / Reject), Saldo Antar Pasangan (Formula I.4) & daftar
# =========================
from core.audit import write_audit
from core.money import MoneyError, dZERO, out, parse_amount, to_d128, to_dec
from core.timeutil import now_utc, wib_date
from services.period import period_service as prd
from services.wallet import wallet_source as ws
from services.split.split_service import _creator_side, _txn, _void_txns, rp, sCOL_S, sCOL_T, sCOL_W
from services.transaction.txn_common import TxnError, check_date, clean_reason, partner_of, period_options


def _for_me(pDb, pUser: dict, pSplitId: int) -> dict:
    vS = pDb[sCOL_S].find_one({"ISPLITID": pSplitId})
    if not vS or vS["IPARTNERID"] != pUser["IUSERID"]:
        raise TxnError(404, "Split bill not found")
    if vS["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "This split bill was voided by your partner")
    return vS


def confirm(pDb, pUser: dict, pSplitId: int, pWalletId, fnTxn) -> dict:
    """Mode EACH: pasangan membayar porsinya dari dompetnya sendiri."""
    vS = _for_me(pDb, pUser, pSplitId)
    if vS["VPAYMODE"] != "EACH" or vS["VPRTSTAT"] != "PENDING":
        raise TxnError(409, "Nothing to confirm for this split bill")
    vW = pDb[sCOL_W].find_one({"IWALLETID": int(pWalletId or 0)})
    if not vW or vW["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "Choose one of your own wallets")
    if vW["VSTATUS"] != "ACTIVE":
        raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    check_date(pDb, wib_date(vS["DSPLITDT"]), [vW])
    ws.assert_not_savings(vW)
    ws.assert_enough(pDb, vW, to_dec(vS["MPRTSHARE"]))

    def work(pSession):
        pDb[sCOL_T].insert_one(_txn(pDb, vS, pUser["IUSERID"], "EXPENSE", vW["IWALLETID"], to_dec(vS["MPRTSHARE"]),
                                    vS.get("VNOTE")), session=pSession)
        pDb[sCOL_S].update_one({"ISPLITID": pSplitId}, {"$set": {
            "VPRTSTAT": "CONFIRMED", "IPRTWLT": vW["IWALLETID"], "DUPDATED": now_utc()}}, session=pSession)

    fnTxn(work)
    write_audit(pDb, pUser["IUSERID"], "SPLIT_CONFIRMED", "SPLIT", pSplitId, {"Wallet": vW["IWALLETID"]})
    return {"Warnings": []}


def reject(pDb, pUser: dict, pSplitId: int, pReason: str, fnTxn) -> None:
    """EACH: porsi tidak dicatat. ONEPAYS: expense & talangan dibatalkan, creator menanggung total."""
    vS = _for_me(pDb, pUser, pSplitId)
    if vS["VPRTSTAT"] not in ("PENDING", "AUTO"):
        raise TxnError(409, "This split bill can no longer be rejected")
    try:
        prd.assert_date_writable(pDb, wib_date(vS["DSPLITDT"]))
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None
    sReason = clean_reason(pReason)
    vNew = dict(vS, VPRTSTAT="REJECTED", VREJECTRSN=sReason, DUPDATED=now_utc())

    def work(pSession):
        if vS["VPAYMODE"] == "ONEPAYS":
            _void_txns(pDb, {"ISPLITID": pSplitId}, f"Split rejected by partner: {sReason}", pUser["IUSERID"], pSession)
            _creator_side(pDb, vNew, pSession)
        pDb[sCOL_S].replace_one({"ISPLITID": pSplitId}, vNew, session=pSession)

    fnTxn(work)
    write_audit(pDb, pUser["IUSERID"], "SPLIT_REJECTED", "SPLIT", pSplitId, {"Reason": sReason})


# =========================
# FORMULA I.4 - SALDO ANTAR PASANGAN
# nSplitBal(partner -> me) = Σ ADVANCE saya untuk pasangan − Σ ADVANCE pasangan untuk saya
#                            − Σ SETTLE pasangan -> saya + Σ SETTLE saya -> pasangan
# > 0: pasangan berhutang ke saya; < 0: saya berhutang ke pasangan
# =========================
def split_balance(pDb, pMeId: int, pPartnerId: int) -> object:
    dBal = dZERO
    for v in pDb[sCOL_T].find({"VTRANSTYPE": "ADVANCE", "VSTATUS": "ACTIVE", "IUSERID": {"$in": [pMeId, pPartnerId]}},
                              {"IUSERID": 1, "MAMOUNT": 1}):
        dBal += to_dec(v["MAMOUNT"]) * (1 if v["IUSERID"] == pMeId else -1)
    for v in pDb["MYFFAFIN_TXNTRANSFRS"].find({"VTRFTYPE": "SETTLE", "VSTATUS": "ACTIVE",
                                               "IUSERID": {"$in": [pMeId, pPartnerId]}},
                                              {"IUSERID": 1, "MAMOUNT": 1}):
        dBal += to_dec(v["MAMOUNT"]) * (1 if v["IUSERID"] == pMeId else -1)
    return dBal


def unpaid_by_split(pDb, pCreatorId: int, pDebtorId: int) -> dict:
    """{ISPLITID: sisa yang belum dibayar} untuk talangan creator -> debtor (mode ONEPAYS)."""
    dLeft = split_balance(pDb, pCreatorId, pDebtorId)
    vOut = {}
    if dLeft <= 0:
        return vOut
    aSplits = pDb[sCOL_S].find({"ICREATORID": pCreatorId, "IPARTNERID": pDebtorId, "VPAYMODE": "ONEPAYS",
                                "VSTATUS": "ACTIVE", "VPRTSTAT": "AUTO"}).sort([("DSPLITDT", -1), ("ISPLITID", -1)])
    for v in aSplits:  # terbaru dulu: pelunasan sudah menutup yang terlama
        if dLeft <= 0:
            break
        dPart = min(dLeft, to_dec(v["MPRTSHARE"]))
        vOut[v["ISPLITID"]] = dPart
        dLeft -= dPart
    return vOut


def write_off(pDb, pUser: dict, pAmount, fnTxn) -> dict:
    """Pemberi talangan merelakan sisa hutang pasangan (mis. hutang 500 rb, dibayar 300 rb, 200 rb dianggap lunas).
    Sisa dipindah dari porsi pasangan ke porsi saya pada split yang belum lunas (terbaru dulu):
    expense saya naik, expense pasangan & talangan turun, sehingga saldo antar pasangan berkurang."""
    vPartner = partner_of(pDb, pUser)
    if not vPartner:
        raise TxnError(409, "No partner account")
    vUnpaid = unpaid_by_split(pDb, pUser["IUSERID"], vPartner["IUSERID"])
    dOwed = sum(vUnpaid.values(), dZERO)
    if dOwed <= 0:
        raise TxnError(409, "Your partner does not owe you anything from split bills")
    try:
        dAmount = parse_amount(pAmount if pAmount not in (None, "") else dOwed, "Amount")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dAmount <= 0 or dAmount > dOwed:
        raise TxnError(422, f"Amount must be between 1 and {rp(dOwed)}")

    aSplits = list(pDb[sCOL_S].find({"ISPLITID": {"$in": list(vUnpaid)}}).sort([("DSPLITDT", -1), ("ISPLITID", -1)]))
    for v in aSplits:  # semua split yang akan diubah harus di periode yang masih terbuka
        try:
            prd.assert_date_writable(pDb, wib_date(v["DSPLITDT"]))
        except prd.PeriodError:
            raise TxnError(409, f"A split bill from {wib_date(v['DSPLITDT'])} is in a closed period; "
                                "reopen that period first") from None
    dLeft, aChanged = dAmount, []
    for v in aSplits:
        if dLeft <= 0:
            break
        dPart = min(dLeft, vUnpaid[v["ISPLITID"]])
        aChanged.append((v, dPart))
        dLeft -= dPart

    def work(pSession):
        for v, dPart in aChanged:
            vNew = dict(v, MMYSHARE=to_d128(to_dec(v["MMYSHARE"]) + dPart),
                        MPRTSHARE=to_d128(to_dec(v["MPRTSHARE"]) - dPart), DUPDATED=now_utc())
            _void_txns(pDb, {"ISPLITID": v["ISPLITID"]}, "Remaining share written off", pUser["IUSERID"], pSession)
            pDb[sCOL_S].replace_one({"ISPLITID": v["ISPLITID"]}, vNew, session=pSession)
            _creator_side(pDb, vNew, pSession)

    fnTxn(work)
    write_audit(pDb, pUser["IUSERID"], "SPLIT_WRITEOFF", "SPLIT", None,
                {"Amount": str(dAmount), "Splits": [v["ISPLITID"] for v, _ in aChanged]})
    return {"WrittenOff": out(dAmount), "Splits": len(aChanged)}


def balance_view(pDb, pUser: dict) -> dict:
    vPartner = partner_of(pDb, pUser)
    if not vPartner:
        return {"Amount": 0, "Direction": "SETTLED", "Text": "Settled", "PartnerName": None}
    sName = vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]
    dBal = split_balance(pDb, pUser["IUSERID"], vPartner["IUSERID"])
    if dBal > 0:
        sDir, sText = "THEY_OWE", f"{sName} owes you {rp(dBal)}"
    elif dBal < 0:
        sDir, sText = "I_OWE", f"You owe {sName} {rp(-dBal)}"
    else:
        sDir, sText = "SETTLED", "Settled"
    return {"Amount": out(abs(dBal)), "Direction": sDir, "Text": sText, "PartnerName": sName}


def _row(pDb, v: dict, pMeId: int, pNames: dict, pCats: dict, pWallets: dict, pUnpaid: dict | None = None) -> dict:
    bMine = v["ICREATORID"] == pMeId
    bOpen = True
    try:
        prd.assert_date_writable(pDb, wib_date(v["DSPLITDT"]))
    except prd.PeriodError:
        bOpen = False
    bActive = v["VSTATUS"] == "ACTIVE"
    dUnpaid = (pUnpaid or {}).get(v["ISPLITID"], dZERO)
    if not bActive:
        sState = "VOID"
    elif v["VPRTSTAT"] == "REJECTED":
        sState = "REJECTED"
    elif v["VPRTSTAT"] == "PENDING":
        sState = "WAITING"
    elif v["VPRTSTAT"] == "SKIPPED":
        sState = "SKIPPED"  # belum dikonfirmasi sampai periodenya di-Close
    elif v["VPAYMODE"] == "ONEPAYS" and dUnpaid > 0:
        sState = "UNPAID"
    else:
        sState = "DONE"
    return {
        "State": sState, "Unpaid": out(dUnpaid),
        "SplitId": v["ISPLITID"], "Date": wib_date(v["DSPLITDT"]).isoformat(), "Mode": v["VPAYMODE"],
        "Category": pCats.get(v["ICATID"]), "CategoryId": v["ICATID"], "Total": out(v["MTOTAL"]),
        "CreatorShare": out(v["MMYSHARE"]), "PartnerShare": out(v["MPRTSHARE"]),
        "MyShare": out(v["MMYSHARE"] if bMine else v["MPRTSHARE"]),
        "Creator": pNames.get(v["ICREATORID"]), "Partner": pNames.get(v["IPARTNERID"]), "IsMine": bMine,
        "Wallet": pWallets.get(v["IWALLETID"]), "WalletId": v["IWALLETID"],
        "PartnerWallet": pWallets.get(v.get("IPRTWLT")), "PartnerStatus": v["VPRTSTAT"],
        "RejectReason": v.get("VREJECTRSN"), "Note": v.get("VNOTE"), "Status": v["VSTATUS"],
        "VoidReason": v.get("VVOIDRSN"),
        "CanEdit": bMine and bActive and bOpen,
        "CanConfirm": (not bMine) and bActive and bOpen and v["VPAYMODE"] == "EACH" and v["VPRTSTAT"] == "PENDING",
        "CanReject": (not bMine) and bActive and bOpen and v["VPRTSTAT"] in ("PENDING", "AUTO"),
    }


vSTATE_FILTER = {"ACTION": ("WAITING", "UNPAID"), "DONE": ("DONE",), "REJECTED": ("REJECTED", "SKIPPED"),
                 "VOID": ("VOID",)}


def list_view(pDb, pUser: dict, pPeriod: str | None, pIncludeVoid: bool, pState: str | None = None) -> dict:
    """pPeriod = kode periode atau 'ALL'; pState = ALL | ACTION | DONE | REJECTED | VOID."""
    iMe = pUser["IUSERID"]
    if not pPeriod:
        pPeriod = prd.current_period(pDb)["VPERIODCD"]
    sState = (pState or "ALL").upper()
    vPartner = partner_of(pDb, pUser)
    vNames = {v["IUSERID"]: v.get("VDISPNAME") or v["VUSERNAME"] for v in pDb["MYFFAFIN_MSTUSERS"].find()}
    vCats = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}
    vWallets = {w["IWALLETID"]: w["VWALLETNM"] for w in pDb[sCOL_W].find()}
    vUnpaid = {}
    if vPartner:  # sisa talangan per split, dua arah
        vUnpaid.update(unpaid_by_split(pDb, iMe, vPartner["IUSERID"]))
        vUnpaid.update(unpaid_by_split(pDb, vPartner["IUSERID"], iMe))
    vFilter = {"$or": [{"ICREATORID": iMe}, {"IPARTNERID": iMe}]}
    if pPeriod != "ALL":
        vFilter["VPERIODCD"] = pPeriod
    if not pIncludeVoid and sState != "VOID":
        vFilter["VSTATUS"] = "ACTIVE"
    aRows = [_row(pDb, v, iMe, vNames, vCats, vWallets, vUnpaid)
             for v in pDb[sCOL_S].find(vFilter).sort([("DSPLITDT", -1), ("ISPLITID", -1)])]
    if sState in vSTATE_FILTER:
        aRows = [r for r in aRows if r["State"] in vSTATE_FILTER[sState]]
    # Kotak masuk: porsi dari pasangan yang menunggu konfirmasi (semua periode yang masih terbuka)
    aInbox = [_row(pDb, v, iMe, vNames, vCats, vWallets) for v in pDb[sCOL_S].find(
        {"IPARTNERID": iMe, "VSTATUS": "ACTIVE", "VPAYMODE": "EACH", "VPRTSTAT": "PENDING"}).sort("DSPLITDT", 1)]
    aInbox = [r for r in aInbox if r["CanConfirm"]]
    return {"Period": pPeriod, "State": sState, "Periods": period_options(pDb), "Items": aRows, "Inbox": aInbox,
            "Balance": balance_view(pDb, pUser)}
