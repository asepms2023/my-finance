# =========================
# SPLIT BILL (BRD 6.12, Formula I) - dibuat, diubah, di-void oleh pembuat (creator)
# Setiap orang hanya mencatat PORSINYA sebagai expense (VSOURCE = SPLIT):
#   EACH    : creator bayar porsinya dari dompetnya; porsi pasangan = item "To confirm" (pasangan pilih dompet)
#   ONEPAYS : creator bayar penuh -> expense porsi creator + ADVANCE porsi pasangan (talangan, bukan expense);
#             porsi pasangan otomatis jadi expense pasangan tanpa dompet (VPRTSTAT = AUTO)
# Pelunasan talangan memakai transfer SETTLE (bukan Partner Net).
# =========================
from decimal import Decimal

from core.audit import write_audit
from core.money import MoneyError, out, parse_amount, to_d128, to_dec
from core.sequence import next_seq
from core.timeutil import now_utc, wib_date, wib_start
from services.period import period_service as prd
from services.wallet import wallet_source as ws
from services.transaction.txn_common import TxnError, check_date, clean_note, clean_reason, parse_date, partner_of

sCOL_S = "MYFFAFIN_TXNSPLITS"
sCOL_T = "MYFFAFIN_TXNTRANS"
sCOL_W = "MYFFAFIN_MSTWALLETS"
sCOL_C = "MYFFAFIN_MSTCATEGRS"
aMODES = ("EACH", "ONEPAYS")


def rp(pAmount) -> str:
    return "Rp " + f"{out(pAmount):,}".replace(",", ".")


def _clean(pDb, pUser: dict, pIn: dict) -> dict:
    vPartner = partner_of(pDb, pUser)
    if not vPartner:
        raise TxnError(409, "Split bill needs a partner account")
    sMode = str(pIn.get("mode") or "").upper()
    if sMode not in aMODES:
        raise TxnError(422, "Choose how it was paid")
    try:
        dTotal = parse_amount(pIn.get("total"), "Total")
        dMine = parse_amount(pIn.get("myShare") if pIn.get("myShare") not in (None, "") else 0, "My share")
    except MoneyError as vErr:
        raise TxnError(422, str(vErr)) from None
    if dTotal <= 0:
        raise TxnError(422, "Total must be greater than 0")
    if dMine < 0 or dMine > dTotal:
        raise TxnError(422, "My share must be between 0 and the total")
    dPartner = dTotal - dMine
    if dPartner <= 0:
        raise TxnError(422, "Your partner's share is 0. Record it as a normal expense instead.")

    vCat = pDb[sCOL_C].find_one({"ICATID": int(pIn.get("categoryId") or 0), "BACTIVE": "Y"})
    if not vCat or vCat["VCATTYPE"] != "EXPENSE":
        raise TxnError(422, "Choose an expense category")
    vW = pDb[sCOL_W].find_one({"IWALLETID": int(pIn.get("walletId") or 0)})
    if not vW:
        raise TxnError(422, "Choose the wallet you paid from")
    if vW["IUSERID"] != pUser["IUSERID"]:
        raise TxnError(403, "You can only pay from your own wallets")
    if vW["VSTATUS"] != "ACTIVE":
        raise TxnError(409, f"Wallet {vW['VWALLETNM']} is archived")
    ws.assert_not_savings(vW)
    dDate = parse_date(pIn.get("date"))
    sPeriod = check_date(pDb, dDate, [vW])
    return {"DSPLITDT": wib_start(dDate), "VPERIODCD": sPeriod, "ICREATORID": pUser["IUSERID"],
            "IPARTNERID": vPartner["IUSERID"], "ICATID": vCat["ICATID"], "MTOTAL": to_d128(dTotal),
            "MMYSHARE": to_d128(dMine), "MPRTSHARE": to_d128(dPartner), "VPAYMODE": sMode,
            "IWALLETID": vW["IWALLETID"], "VNOTE": clean_note(pIn.get("note")), **_goal_link(pDb, pUser, pIn)}


def _goal_link(pDb, pUser: dict, pIn: dict) -> dict:
    if pIn.get("goalItemId") is None:
        return {}  # tidak dikirim: tautan lama (bila ada) tetap
    if not pIn.get("goalItemId"):
        return {"IGITEMID": None, "IGOALID": None}
    from services.goal.goal_items import check_link
    return check_link(pDb, pUser, pIn.get("goalItemId"))


def _txn(pDb, pSplit: dict, pUserId: int, pType: str, pWalletId, pAmount: Decimal, pNote: str | None) -> dict:
    dNow = now_utc()
    return {"ITRANSID": next_seq(pDb, "SE_TXNTRANS"), "DTRANSDT": pSplit["DSPLITDT"], "VPERIODCD": pSplit["VPERIODCD"],
            "IUSERID": pUserId, "IWALLETID": pWalletId, "ICATID": pSplit["ICATID"], "VTRANSTYPE": pType,
            "MAMOUNT": to_d128(pAmount), "VNOTE": pNote, "VSOURCE": "SPLIT", "ISPLITID": pSplit["ISPLITID"],
            "ISCHEDID": None, "ITRFID": None, "IRECITID": None, "VSTATUS": "ACTIVE", "VVOIDRSN": None,
            "ICREATEDBY": pSplit["ICREATORID"], "DCREATED": dNow, "DUPDATED": dNow}


def _void_txns(pDb, pFilter: dict, pReason: str, pBy: int, pSession=None) -> None:
    dNow = now_utc()
    pDb[sCOL_T].update_many(dict(pFilter, VSTATUS="ACTIVE"), {"$set": {
        "VSTATUS": "VOID", "VVOIDRSN": pReason, "IVOIDBY": pBy, "DVOIDED": dNow, "DUPDATED": dNow}}, session=pSession)


def _creator_side(pDb, pSplit: dict, pSession=None) -> None:
    """(Re)buat transaksi sisi creator + porsi otomatis pasangan (ONEPAYS)."""
    dMine, dPartner = to_dec(pSplit["MMYSHARE"]), to_dec(pSplit["MPRTSHARE"])
    sNote = pSplit.get("VNOTE")
    aDocs = []
    if pSplit["VPAYMODE"] == "ONEPAYS" and pSplit.get("VPRTSTAT") == "REJECTED":
        dMine = to_dec(pSplit["MTOTAL"])  # pasangan menolak: creator menanggung semuanya
    if dMine > 0:
        aDocs.append(_txn(pDb, pSplit, pSplit["ICREATORID"], "EXPENSE", pSplit["IWALLETID"], dMine, sNote))
    if pSplit["VPAYMODE"] == "ONEPAYS" and pSplit.get("VPRTSTAT") != "REJECTED" and dPartner > 0:
        aDocs.append(_txn(pDb, pSplit, pSplit["ICREATORID"], "ADVANCE", pSplit["IWALLETID"], dPartner, sNote))
        aDocs.append(_txn(pDb, pSplit, pSplit["IPARTNERID"], "EXPENSE", None, dPartner, sNote))
    for vDoc in aDocs:
        pDb[sCOL_T].insert_one(vDoc, session=pSession)


def _own_split(pDb, pUser: dict, pSplitId: int) -> dict:
    vS = pDb[sCOL_S].find_one({"ISPLITID": pSplitId})
    if not vS:
        raise TxnError(404, "Split bill not found")
    if vS["ICREATORID"] != pUser["IUSERID"]:
        raise TxnError(403, "Only the person who recorded this split can change it")
    if vS["VSTATUS"] != "ACTIVE":
        raise TxnError(409, "This split bill is void")
    try:
        prd.assert_date_writable(pDb, wib_date(vS["DSPLITDT"]))
    except prd.PeriodError as vErr:
        raise TxnError(vErr.nHttp, vErr.sMessage) from None
    return vS


def _creator_pays(pSplit: dict) -> Decimal:
    """Uang yang keluar dari dompet pembuat: seluruh total (ONEPAYS) atau porsinya sendiri (EACH)."""
    return to_dec(pSplit["MTOTAL"] if pSplit["VPAYMODE"] == "ONEPAYS" else pSplit["MMYSHARE"])


def _assert_wallet(pDb, pSplit: dict, pRelease: Decimal = Decimal(0)) -> None:
    dNeed = _creator_pays(pSplit)
    if dNeed > 0:
        ws.assert_enough(pDb, pDb[sCOL_W].find_one({"IWALLETID": pSplit["IWALLETID"]}), dNeed, pRelease)


def create(pDb, pUser: dict, pIn: dict, fnTxn) -> dict:
    vFields = _clean(pDb, pUser, pIn)
    _assert_wallet(pDb, vFields)
    dNow = now_utc()
    vSplit = dict(vFields, ISPLITID=next_seq(pDb, "SE_TXNSPLITS"),
                  VPRTSTAT="AUTO" if vFields["VPAYMODE"] == "ONEPAYS" else "PENDING",
                  IPRTWLT=None, VREJECTRSN=None, VSTATUS="ACTIVE", VVOIDRSN=None, DCREATED=dNow, DUPDATED=dNow)

    def work(pSession):
        pDb[sCOL_S].insert_one(vSplit, session=pSession)
        _creator_side(pDb, vSplit, pSession)

    fnTxn(work)
    write_audit(pDb, pUser["IUSERID"], "SPLIT_CREATED", "SPLIT", vSplit["ISPLITID"],
                {"Mode": vSplit["VPAYMODE"], "Total": str(to_dec(vSplit["MTOTAL"])),
                 "Mine": str(to_dec(vSplit["MMYSHARE"]))})
    _notify_partner(pDb, pUser, vSplit)
    return {"SplitId": vSplit["ISPLITID"]}


def _notify_partner(pDb, pUser: dict, pSplit: dict) -> None:
    """Lonceng pasangan (+ email harian bila aktif): ada split bill baru yang melibatkan dia."""
    if to_dec(pSplit["MPRTSHARE"]) <= 0:
        return
    try:
        from services.notify.notify_store import emit
        vCat = pDb["MYFFAFIN_MSTCATEGRS"].find_one({"ICATID": pSplit["ICATID"]}) or {}
        emit(pDb, pSplit["IPARTNERID"], "PARTNER", "SPLIT_AUTO" if pSplit["VPAYMODE"] == "ONEPAYS" else "SPLIT_CONFIRM",
             {"Who": pUser.get("VDISPNAME") or pUser["VUSERNAME"], "Cat": vCat.get("VCATNM", "-"),
              "DDate": wib_date(pSplit["DSPLITDT"]).isoformat(), "MAmt": str(to_dec(pSplit["MPRTSHARE"]))},
             "/transactions?splits=1", [f"SPLIT:{pSplit['ISPLITID']}:U{pSplit['IPARTNERID']}"])
    except Exception:  # noqa: BLE001 - notifikasi tidak boleh menggagalkan simpan split
        pass


def update(pDb, pUser: dict, pSplitId: int, pIn: dict, fnTxn) -> dict:
    """Ubah split; transaksi turunan dibentuk ulang. Mode tidak bisa diubah (void lalu buat baru)."""
    vOld = _own_split(pDb, pUser, pSplitId)
    vFields = _clean(pDb, pUser, pIn)
    if vFields["VPAYMODE"] != vOld["VPAYMODE"]:
        raise TxnError(409, "The payment mode cannot be changed. Void this split and record it again.")
    vNew = dict(vOld, **vFields, DUPDATED=now_utc())
    _assert_wallet(pDb, vNew, _creator_pays(vOld) if vOld["IWALLETID"] == vNew["IWALLETID"] else Decimal(0))
    aWarn = []
    # Mode EACH yang sudah dikonfirmasi pasangan: jika porsi/tanggal berubah, pasangan harus konfirmasi ulang
    bReconfirm = (vOld["VPAYMODE"] == "EACH" and vOld["VPRTSTAT"] == "CONFIRMED"
                  and (to_dec(vOld["MPRTSHARE"]) != to_dec(vNew["MPRTSHARE"]) or vOld["DSPLITDT"] != vNew["DSPLITDT"]))
    if vOld["VPAYMODE"] == "EACH" and vOld["VPRTSTAT"] == "REJECTED":
        vNew["VPRTSTAT"], vNew["VREJECTRSN"] = "PENDING", None  # diubah setelah ditolak -> minta konfirmasi lagi
    if bReconfirm:
        vNew.update(VPRTSTAT="PENDING", IPRTWLT=None)
        aWarn.append("Your partner's share changed, so they need to confirm it again.")

    def work(pSession):
        sWhy = "Split bill edited"
        _void_txns(pDb, {"ISPLITID": pSplitId, "IUSERID": vOld["ICREATORID"]}, sWhy, pUser["IUSERID"], pSession)
        if vOld["VPAYMODE"] == "ONEPAYS" or bReconfirm:
            _void_txns(pDb, {"ISPLITID": pSplitId, "IUSERID": vOld["IPARTNERID"]}, sWhy, pUser["IUSERID"], pSession)
        elif vOld["VPRTSTAT"] == "CONFIRMED":  # kategori / catatan ikut diperbarui
            pDb[sCOL_T].update_many({"ISPLITID": pSplitId, "IUSERID": vOld["IPARTNERID"], "VSTATUS": "ACTIVE"},
                                    {"$set": {"ICATID": vNew["ICATID"], "VNOTE": vNew.get("VNOTE"),
                                              "DUPDATED": now_utc()}}, session=pSession)
        pDb[sCOL_S].replace_one({"ISPLITID": pSplitId}, vNew, session=pSession)
        _creator_side(pDb, vNew, pSession)

    fnTxn(work)
    write_audit(pDb, pUser["IUSERID"], "SPLIT_UPDATED", "SPLIT", pSplitId,
                {"Total": str(to_dec(vNew["MTOTAL"])), "Mine": str(to_dec(vNew["MMYSHARE"]))})
    return {"Warnings": aWarn}


def void(pDb, pUser: dict, pSplitId: int, pReason: str, fnTxn) -> None:
    vS = _own_split(pDb, pUser, pSplitId)
    sReason = clean_reason(pReason)

    def work(pSession):
        _void_txns(pDb, {"ISPLITID": pSplitId}, f"Split bill void: {sReason}", pUser["IUSERID"], pSession)
        pDb[sCOL_S].update_one({"ISPLITID": pSplitId}, {"$set": {
            "VSTATUS": "VOID", "VVOIDRSN": sReason, "DUPDATED": now_utc()}}, session=pSession)

    fnTxn(work)
    write_audit(pDb, pUser["IUSERID"], "SPLIT_VOID", "SPLIT", pSplitId,
                {"Total": str(to_dec(vS["MTOTAL"])), "Reason": sReason})
