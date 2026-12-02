# =========================
# PENGINGAT EMAIL - kirim 1 email per user per hari (hanya bila ada isi), catat yang terkirim (anti-dobel)
#   daily_notify : dipanggil job harian 07:00 WIB (routers/jobs.py)
#   preview      : isi email hari ini untuk user yang login (Settings → "Preview")
#   send_test    : kirim isi email hari ini ke diri sendiri, tanpa menandai terkirim
# Email dimatikan per user di Settings (BNOTIFEML = "N").
# =========================
from html import escape

from core.audit import write_audit
from core.mailer import MailError, send_mail
from core.sequence import next_seq
from core.settings import get_settings
from core.timeutil import now_utc, today_wib
from services.notify import notify_collect as nc
from services.transaction.txn_common import TxnError

vSECTIONS = [("BILL", "Bills due soon"), ("CARD", "Credit card bills"), ("RECUR", "Recurring to confirm"),
             ("CLOSE", "Period Closing")]


def _name(pUser: dict) -> str:
    return pUser.get("VDISPNAME") or pUser["VUSERNAME"]


def _email_on(pDb, pUserId: int) -> bool:
    vCfg = pDb["MYFFAFIN_MSTCONFIGS"].find_one({"IUSERID": pUserId}) or {}
    return vCfg.get("BNOTIFEML", "Y") == "Y"


def build_email(pUser: dict, pItems: list[dict]) -> tuple[str, str, str]:
    sUrl = get_settings().FRONTEND_ORIGIN.rstrip("/")
    nBills = sum(1 for x in pItems if x["Kind"] in ("BILL", "CARD"))
    sSubject = f"MY FINANCE · {nBills} bill(s) due soon" if nBills else "MY FINANCE · reminder"
    aText, aHtml = [f"Hi {_name(pUser)},", ""], [f"<p>Hi {escape(_name(pUser))},</p>"]
    for sKind, sTitle in vSECTIONS:
        aX = [x for x in pItems if x["Kind"] == sKind]
        if not aX:
            continue
        aText += [sTitle + ":"] + [f"- {x['Text']}  {sUrl}{x['Path']}" for x in aX] + [""]
        aHtml.append(f"<p style='margin:16px 0 4px;font-weight:600;color:#1e3a5f'>{escape(sTitle)}</p>"
                     "<ul style='margin:0'>")
        aHtml += [f"<li style='margin:4px 0'><a href='{sUrl}{x['Path']}' style='color:#2563eb;text-decoration:none'>"
                  f"{escape(x['Text'])}</a></li>" for x in aX]
        aHtml.append("</ul>")
    aText += [f"Open MY FINANCE: {sUrl}", "", "You get this email once per reminder. Turn it off in Users & Settings."]
    aHtml.append(f"<p style='margin-top:20px'><a href='{sUrl}' style='background:#3B82F6;color:#fff;padding:10px 16px;"
                 "border-radius:8px;text-decoration:none'>Open MY FINANCE</a></p>"
                 "<p style='color:#64748b;font-size:12px'>You get this email once per reminder. "
                 "Turn it off in Users &amp; Settings.</p>")
    return sSubject, "\n".join(aText), "".join(aHtml)


def _mark(pDb, pUserId: int, pKeys: list[str]) -> None:
    dNow = now_utc()
    for sKey in pKeys:
        if not pDb[nc.sCOL_N].find_one({"VNOTIFKEY": sKey}, {"_id": 1}):
            pDb[nc.sCOL_N].insert_one({"INOTIFID": next_seq(pDb, "SE_LOGNOTIFS"), "VNOTIFKEY": sKey,
                                       "IUSERID": pUserId, "DSENT": dNow})


def daily_notify(pDb) -> dict:
    vOut = {}
    for vU in pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}):
        sName = _name(vU)
        if not _email_on(pDb, vU["IUSERID"]):
            vOut[sName] = "email off"
            continue
        aItems = nc.digest(pDb, vU)
        if not aItems:
            vOut[sName] = "nothing to send"
            continue
        sSubject, sText, sHtml = build_email(vU, aItems)
        try:
            send_mail(vU["VEMAILPRI"], sSubject, sText, sHtml)
        except MailError:
            vOut[sName] = "send failed (will retry tomorrow)"
            continue
        _mark(pDb, vU["IUSERID"], [k for x in aItems for k in x["Keys"]])
        write_audit(pDb, None, "NOTIF_SENT", "USER", vU["IUSERID"],
                    {"Date": today_wib().isoformat(), "Items": [x["Keys"][0] for x in aItems]})
        vOut[sName] = f"sent {len(aItems)} item(s)"
    return vOut


def preview(pDb, pUser: dict) -> dict:
    aItems = nc.digest(pDb, pUser, pIncludeSent=True)
    return {"EmailOn": _email_on(pDb, pUser["IUSERID"]), "Today": today_wib().isoformat(),
            "Items": [{"Kind": x["Kind"], "Text": x["Text"], "Path": x["Path"], "Sent": x["Sent"]} for x in aItems]}


def send_test(pDb, pUser: dict) -> dict:
    aItems = nc.digest(pDb, pUser, pIncludeSent=True)
    if not aItems:
        raise TxnError(409, "Nothing to remind today, so there is no email to test")
    sSubject, sText, sHtml = build_email(pUser, aItems)
    try:
        send_mail(pUser["VEMAILPRI"], "[TEST] " + sSubject, sText, sHtml)
    except MailError as vErr:
        raise TxnError(503, "Email service is unavailable. Check the Gmail settings.") from vErr
    write_audit(pDb, pUser["IUSERID"], "NOTIF_TEST", "USER", pUser["IUSERID"], {"Items": len(aItems)})
    return {"SentTo": pUser["VEMAILPRI"], "Items": len(aItems)}
