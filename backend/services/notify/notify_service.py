# =========================
# EMAIL NOTIFIKASI - dua bahasa dalam satu email: Indonesia, garis pemisah, lalu Inggris (miring)
#   daily_notify : job harian 07:00 WIB (routers/jobs.py): hitung pengingat semua user, lalu kirim 1 email per user
#                  berisi semua notifikasi yang emailnya masih PENDING (hanya bila ada isi)
#   send_now     : email langsung untuk satu notifikasi (keamanan, pengingat split bill)
#   preview      : isi email berikutnya + yang sudah terkirim hari ini (Settings)
#   send_test    : kirim isi email ke diri sendiri, tanpa menandai terkirim
# Saklar per jenis & saklar utama: notify_kinds. Keamanan dan kode reset password selalu dikirim.
# =========================
from datetime import timedelta
from html import escape

from core.audit import write_audit
from core.mailer import MailError, send_mail
from core.settings import get_settings
from core.timeutil import now_utc, today_wib, wib_start
from services.notify import notify_kinds as nk
from services.notify import notify_store as ns
from services.notify import notify_text as nt
from services.transaction.txn_common import TxnError

aGROUP_ORDER = ["SYSTEM", "GOALS", "BILLS", "BUDGET", "PARTNER"]
sINK, sMUTED, sLINK = "#1e3a5f", "#64748b", "#2563eb"


def _name(pUser: dict) -> str:
    return pUser.get("VDISPNAME") or pUser["VUSERNAME"]


def _url() -> str:
    return get_settings().FRONTEND_ORIGIN.rstrip("/")


# =========================
# KERANGKA EMAIL DUA BAHASA
# =========================
def bilingual(fnPart, sButtonId: str | None = None, sButtonEn: str | None = None, sHref: str | None = None,
              sFootId: str = "", sFootEn: str = "") -> tuple[str, str]:
    """fnPart(sLang) -> (baris teks, html isi). Hasil: (text, html) lengkap; versi Inggris dimiringkan."""
    aText, aHtml = [], []
    for sLang in ("ID", "EN"):
        aT, sH = fnPart(sLang)
        sBtn = sButtonId if sLang == "ID" else sButtonEn
        sFoot = sFootId if sLang == "ID" else sFootEn
        if sBtn and sHref:
            aT += ["", f"{sBtn}: {sHref}"]
            sH += (f"<p style='margin:18px 0 6px'><a href='{escape(sHref)}' style='background:#3B82F6;color:#fff;"
                   f"padding:10px 16px;border-radius:8px;text-decoration:none;font-style:normal'>{escape(sBtn)}</a></p>")
        if sFoot:
            aT += ["", sFoot]
            sH += f"<p style='color:{sMUTED};font-size:12px'>{escape(sFoot)}</p>"
        if sLang == "ID":
            aText += aT + ["", "-" * 40, ""]
            aHtml.append(f"<div>{sH}</div><hr style='border:0;border-top:1px solid #cbd5e1;margin:24px 0'>")
        else:
            aText += aT
            aHtml.append(f"<div style='font-style:italic;color:#334155'>{sH}</div>")
    sHtml = ("<div style='font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#0f172a;"
             f"max-width:600px'>{''.join(aHtml)}</div>")
    return "\n".join(aText), sHtml


def _hi(pUser: dict, sLang: str) -> str:
    return f"{'Halo' if sLang == 'ID' else 'Hi'} {_name(pUser)},"


def build_digest(pUser: dict, pDocs: list[dict]) -> tuple[str, str, str]:
    sUrl = _url()
    n = len(pDocs)
    sSubject = f"myfinaa · {n} pengingat / {n} reminder{'s' if n > 1 else ''}"

    def part(sLang):
        aT, aH = [_hi(pUser, sLang)], [f"<p>{escape(_hi(pUser, sLang))}</p>"]
        for sGroup in aGROUP_ORDER:
            aX = [d for d in pDocs if nk.vKIND.get(d["VKIND"], ("", "SYSTEM"))[1] == sGroup]
            if not aX:
                continue
            sTitle = nt.vGROUP_TITLE[sGroup][0 if sLang == "ID" else 1]
            aT += ["", sTitle + ":"]
            aH.append(f"<p style='margin:16px 0 4px;font-weight:600;color:{sINK}'>{escape(sTitle)}</p><ul style='margin:0;padding-left:20px'>")
            for d in aX:
                _, sT, sX = nt.render(d["VCODE"], d.get("OPARAMS"), sLang)
                sHref = sUrl + (d.get("VPATH") or "/")
                aT.append(f"- {sT}: {sX}  {sHref}")
                aH.append(f"<li style='margin:4px 0'><b>{escape(sT)}</b> · <a href='{escape(sHref)}' "
                          f"style='color:{sLINK};text-decoration:none'>{escape(sX)}</a></li>")
            aH.append("</ul>")
        return aT, "".join(aH)

    sText, sHtml = bilingual(part, "Buka myfinaa", "Open myfinaa", sUrl,
                             "Setiap pengingat dikirim sekali. Atur jenis notifikasi di Users & Settings › Notifikasi.",
                             "Each reminder is sent once. Choose which notifications you get in Users & Settings › Notifications.")
    return sSubject, sText, sHtml


def build_single(pUser: dict, pDoc: dict) -> tuple[str, str, str]:
    _, sTi, _ = nt.render(pDoc["VCODE"], pDoc.get("OPARAMS"), "ID")
    _, sTe, _ = nt.render(pDoc["VCODE"], pDoc.get("OPARAMS"), "EN")
    sHref = _url() + (pDoc.get("VPATH") or "/")
    bSec = pDoc["VKIND"] == "SECURITY"

    def part(sLang):
        _, sT, sX = nt.render(pDoc["VCODE"], pDoc.get("OPARAMS"), sLang)
        return ([_hi(pUser, sLang), "", sT, sX],
                f"<p>{escape(_hi(pUser, sLang))}</p><p style='margin:12px 0 4px;font-weight:600;color:{sINK}'>"
                f"{escape(sT)}</p><p style='margin:0'>{escape(sX)}</p>")

    sText, sHtml = bilingual(
        part, "Buka myfinaa", "Open myfinaa", sHref,
        "Email keamanan ini selalu dikirim dan nggak bisa dinonaktifkan." if bSec else
        "Atur jenis notifikasi di Users & Settings › Notifikasi.",
        "Security emails are always sent and cannot be turned off." if bSec else
        "Choose which notifications you get in Users & Settings › Notifications.")
    return f"myfinaa · {sTi} / {sTe}", sText, sHtml


# =========================
# KIRIM
# =========================
def _mark_sent(pDb, pDocs: list[dict]) -> None:
    pDb[ns.sCOL].update_many({"INOTIFID": {"$in": [d["INOTIFID"] for d in pDocs]}},
                             {"$set": {"VEMLST": "SENT", "DEMLSENT": now_utc()}})


def send_now(pDb, pUser: dict, pDoc: dict | None) -> bool:
    """Email langsung untuk satu notifikasi yang emailnya PENDING. Gagal kirim -> tetap PENDING (ikut email harian)."""
    if not pDoc or pDoc.get("VEMLST") != "PENDING" or not pUser.get("VEMAILPRI"):
        return False
    try:
        send_mail(pUser["VEMAILPRI"], *build_single(pUser, pDoc))
    except MailError:
        return False
    _mark_sent(pDb, [pDoc])
    return True


def notify_now(pDb, pUser: dict, sKind: str, sCode: str, pParams: dict, sPath: str | None, sKey: str) -> dict | None:
    """Notifikasi kejadian (bukan terjadwal) + email langsung bila emailnya aktif."""
    vDoc = ns.emit(pDb, pUser["IUSERID"], sKind, sCode, pParams, sPath, [("NOW", sKey)])
    send_now(pDb, pUser, vDoc)
    return vDoc


def _pending(pDb, pUser: dict) -> list[dict]:
    vPref = nk.prefs(pDb, pUser["IUSERID"])
    aDocs = list(pDb[ns.sCOL].find({"IUSERID": pUser["IUSERID"], "VEMLST": "PENDING",
                                    "DCREATED": {"$gte": now_utc() - timedelta(days=ns.nKEEP_DAYS)}}).sort("DCREATED", 1))
    aOff = [d for d in aDocs if not nk.channels(vPref, d["VKIND"], d.get("ASLOTS") or ["NOW"])[1]]
    if aOff:  # email jenis ini dimatikan setelah notifikasi dibuat
        pDb[ns.sCOL].update_many({"INOTIFID": {"$in": [d["INOTIFID"] for d in aOff]}}, {"$set": {"VEMLST": "NONE"}})
    return [d for d in aDocs if d not in aOff]


def daily_notify(pDb) -> dict:
    vOut = {}
    ns.ensure_indexes(pDb)
    ns.cleanup(pDb)
    for vU in pDb["MYFFAFIN_MSTUSERS"].find({"BACTIVE": "Y"}):
        sName = _name(vU)
        try:
            ns.scan(pDb, vU, bForce=True)
        except Exception as vErr:  # noqa: BLE001 - satu user gagal dihitung tidak menghentikan user lain
            vOut[sName] = f"scan failed: {vErr!r}"[:200]
            continue
        aDocs = _pending(pDb, vU)
        if not aDocs:
            vOut[sName] = "nothing to send"
            continue
        if not vU.get("VEMAILPRI"):
            vOut[sName] = "no email address"
            continue
        try:
            send_mail(vU["VEMAILPRI"], *build_digest(vU, aDocs))
        except MailError:
            vOut[sName] = "send failed (will retry tomorrow)"
            continue
        _mark_sent(pDb, aDocs)
        write_audit(pDb, None, "NOTIF_SENT", "USER", vU["IUSERID"],
                    {"Date": today_wib().isoformat(), "Items": [d["VKEY"] for d in aDocs]})
        vOut[sName] = f"sent {len(aDocs)} item(s)"
    return vOut


def _preview_docs(pDb, pUser: dict) -> list[dict]:
    ns.scan(pDb, pUser)
    dToday = wib_start(today_wib())
    aDocs = _pending(pDb, pUser)
    aSent = list(pDb[ns.sCOL].find({"IUSERID": pUser["IUSERID"], "VEMLST": "SENT", "DEMLSENT": {"$gte": dToday}})
                 .sort("DCREATED", 1))
    return aDocs + aSent


def preview(pDb, pUser: dict) -> dict:
    from core.i18n import vLangCtx
    sLang = vLangCtx.get()
    aOut = []
    for d in _preview_docs(pDb, pUser):
        _, sT, sX = nt.render(d["VCODE"], d.get("OPARAMS"), sLang)
        aOut.append({"Kind": d["VKIND"], "Title": sT, "Text": sX, "Path": d.get("VPATH"), "Sent": d["VEMLST"] == "SENT"})
    return {"EmailOn": nk.prefs(pDb, pUser["IUSERID"])["_Email"], "Today": today_wib().isoformat(), "Items": aOut}


def send_test(pDb, pUser: dict) -> dict:
    aDocs = _preview_docs(pDb, pUser)
    if not aDocs:
        raise TxnError(409, "Nothing to remind today, so there is no email to test")
    sSubject, sText, sHtml = build_digest(pUser, aDocs)
    try:
        send_mail(pUser["VEMAILPRI"], "[TEST] " + sSubject, sText, sHtml)
    except MailError as vErr:
        raise TxnError(503, "Email service is unavailable. Check the Gmail settings.") from vErr
    write_audit(pDb, pUser["IUSERID"], "NOTIF_TEST", "USER", pUser["IUSERID"], {"Items": len(aDocs)})
    return {"SentTo": pUser["VEMAILPRI"], "Items": len(aDocs)}
