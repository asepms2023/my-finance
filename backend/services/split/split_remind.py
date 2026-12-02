# =========================
# SPLIT BILL - status pelunasan per split & pengingat email ke pasangan
# - Pelunasan dialokasikan ke talangan TERLAMA dulu (FIFO): sisa saldo hutang = talangan terbaru yang belum lunas
# - Pengingat: email ke pasangan berisi porsi yang belum dikonfirmasi & talangan yang belum dibayar.
#   Boleh dikirim kapan saja, maksimal nREMIND_MAX kali dalam nREMIND_HOURS jam terakhir (jendela bergulir).
# =========================
from datetime import timedelta

from core.audit import write_audit
from core.mailer import MailError, send_mail
from core.money import dZERO, out, to_dec
from core.settings import get_settings
from core.timeutil import now_utc, wib_date
from services.split.split_partner import split_balance, unpaid_by_split
from services.split.split_service import rp, sCOL_S
from services.transaction.txn_common import TxnError, partner_of

nREMIND_HOURS = 6
nREMIND_MAX = 3


def _recent_reminders(pDb, pUserId: int) -> list:
    """Waktu kirim pengingat dalam nREMIND_HOURS jam terakhir, terlama dulu."""
    dFrom = now_utc() - timedelta(hours=nREMIND_HOURS)
    return [v["DLOGDT"] for v in pDb["MYFFAFIN_LOGAUDITS"].find(
        {"IACTORID": pUserId, "VACTION": "SPLIT_REMINDER", "DLOGDT": {"$gte": dFrom}}).sort("DLOGDT", 1)]


def reminder_info(pDb, pUser: dict) -> dict:
    """Apakah tombol pengingat aktif, dan kapan terakhir dikirim."""
    vPartner = partner_of(pDb, pUser)
    if not vPartner:
        return {"CanRemind": False, "Reason": None, "LastSent": None}
    nPending = pDb[sCOL_S].count_documents({"ICREATORID": pUser["IUSERID"], "VSTATUS": "ACTIVE",
                                            "VPAYMODE": "EACH", "VPRTSTAT": "PENDING"})
    dOwed = split_balance(pDb, pUser["IUSERID"], vPartner["IUSERID"])
    aRecent = _recent_reminders(pDb, pUser["IUSERID"])
    dLast = aRecent[-1] if aRecent else None
    dNextAt = aRecent[0] + timedelta(hours=nREMIND_HOURS) if len(aRecent) >= nREMIND_MAX else None
    sReason = None
    if nPending == 0 and dOwed <= 0:
        sReason = "Nothing to remind"
    elif not vPartner.get("VEMAILPRI"):
        sReason = "Your partner has no email address"
    elif dNextAt:
        sReason = f"Sent {nREMIND_MAX} times in the last {nREMIND_HOURS} hours; you can send again later"
    return {"CanRemind": sReason is None, "Reason": sReason, "Pending": nPending, "Owed": out(max(dZERO, dOwed)),
            "LastSent": dLast.isoformat() if dLast else None, "SentRecently": len(aRecent),
            "Max": nREMIND_MAX, "NextAt": dNextAt.isoformat() if dNextAt else None}


def send_reminder(pDb, pUser: dict) -> dict:
    vInfo = reminder_info(pDb, pUser)
    if not vInfo["CanRemind"]:
        raise TxnError(409, vInfo["Reason"] or "Nothing to remind")
    vPartner = partner_of(pDb, pUser)
    sMe = pUser.get("VDISPNAME") or pUser["VUSERNAME"]
    sThey = vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]
    vCats = {c["ICATID"]: c["VCATNM"] for c in pDb["MYFFAFIN_MSTCATEGRS"].find()}

    aLines = []
    for v in pDb[sCOL_S].find({"ICREATORID": pUser["IUSERID"], "VSTATUS": "ACTIVE", "VPAYMODE": "EACH",
                               "VPRTSTAT": "PENDING"}).sort("DSPLITDT", 1):
        aLines.append(f"Please confirm: {vCats.get(v['ICATID'])} on {wib_date(v['DSPLITDT']).strftime('%d %b %Y')}"
                      f" - your share {rp(v['MPRTSHARE'])}")
    vUnpaid = unpaid_by_split(pDb, pUser["IUSERID"], vPartner["IUSERID"])
    for v in pDb[sCOL_S].find({"ISPLITID": {"$in": list(vUnpaid)}}).sort("DSPLITDT", 1):
        aLines.append(f"Not paid back yet: {vCats.get(v['ICATID'])} on {wib_date(v['DSPLITDT']).strftime('%d %b %Y')}"
                      f" - {rp(vUnpaid[v['ISPLITID']])}")
    dOwed = to_dec(vInfo["Owed"])
    sUrl = get_settings().FRONTEND_ORIGIN.rstrip("/")
    sTotal = f"In total you owe {sMe} {rp(dOwed)}." if dOwed > 0 else ""
    sText = (f"Hi {sThey},\n\n{sMe} sent you a reminder about split bills in MY FINANCE:\n\n"
             + "\n".join(f"- {s}" for s in aLines)
             + f"\n\n{sTotal}\nOpen MY FINANCE: {sUrl}/transactions?splits=1\n")
    sHtml = (f"<p>Hi {sThey},</p><p>{sMe} sent you a reminder about split bills in MY FINANCE:</p><ul>"
             + "".join(f"<li>{s}</li>" for s in aLines) + "</ul>"
             + (f"<p><b>{sTotal}</b></p>" if sTotal else "")
             + f"<p><a href='{sUrl}/transactions?splits=1' style='background:#3B82F6;color:#fff;padding:10px 16px;"
             "border-radius:8px;text-decoration:none'>Open MY FINANCE</a></p>")
    try:
        send_mail(vPartner["VEMAILPRI"], f"MY FINANCE - Split bill reminder from {sMe}", sText, sHtml)
    except MailError as vErr:
        raise TxnError(503, "Email service is unavailable. Please try again later.") from vErr
    write_audit(pDb, pUser["IUSERID"], "SPLIT_REMINDER", "SPLIT", None,
                {"To": vPartner["IUSERID"], "Pending": vInfo["Pending"], "Owed": str(dOwed)})
    return {"SentTo": sThey}
