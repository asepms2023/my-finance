# =========================
# SPLIT BILL - status pelunasan per split & pengingat email ke pasangan
# - Pelunasan dialokasikan ke talangan TERLAMA dulu (FIFO): sisa saldo hutang = talangan terbaru yang belum lunas
# - Pengingat: notifikasi lonceng + email (dua bahasa) ke pasangan berisi porsi yang belum dikonfirmasi & talangan
#   yang belum dibayar. Pasangan bisa mematikan emailnya (jenis REMIND); lonceng tetap masuk.
#   Boleh dikirim kapan saja, maksimal nREMIND_MAX kali dalam nREMIND_HOURS jam terakhir (jendela bergulir).
# =========================
from datetime import timedelta

from core.audit import write_audit
from core.money import dZERO, out, to_dec
from core.timeutil import now_utc
from services.split.split_partner import split_balance
from services.split.split_service import sCOL_S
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
    dOwed = to_dec(vInfo["Owed"])
    from services.notify import notify_service as nsv
    vDoc = nsv.notify_now(pDb, vPartner, "REMIND", "SPLIT_REMIND",
                          {"Who": sMe, "Pending": vInfo["Pending"], "MOwed": str(dOwed)},
                          "/transactions?splits=1", f"REMIND:{pUser['IUSERID']}:{now_utc().isoformat()}")
    bEmail = bool(vDoc and vDoc.get("VEMLST") != "NONE")
    write_audit(pDb, pUser["IUSERID"], "SPLIT_REMINDER", "SPLIT", None,
                {"To": vPartner["IUSERID"], "Pending": vInfo["Pending"], "Owed": str(dOwed), "Email": bEmail})
    return {"SentTo": sThey, "Email": bEmail}
