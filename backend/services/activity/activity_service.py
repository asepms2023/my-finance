# =========================
# LOG AKTIVITAS (Settings › Log aktivitas) - membaca MYFFAFIN_LOGAUDITS
# - Isi: aktivitas Anda, pasangan, dan sistem (job harian). Hanya baca; log tidak bisa diubah dari aplikasi.
# - Filter: siapa (ALL/ME/PARTNER/SYSTEM), kelompok, kata kunci, rentang hari; halaman server (20 per halaman).
# - Label dua bahasa per jenis aktivitas; jenis yang belum punya label ditampilkan dari kodenya.
# - Ringkasan detail dibuat dari isi VDETAIL yang mudah dibaca (nominal, nama, alasan); detail lengkap bisa dibuka.
# =========================
import json
import re
from datetime import timedelta

from core.i18n import vLangCtx
from core.money import to_dec
from core.timeutil import now_utc, to_wib
from services.transaction.txn_common import TxnError, partner_of

sCOL = "MYFFAFIN_LOGAUDITS"

# entitas -> kelompok
vGROUP_OF = {
    "USER": "SECURITY", "DEVICE": "SECURITY", "TRANS": "TRANS", "TRANSFER": "TRANSFER", "WALLET": "WALLET",
    "SCHEDULE": "INSTALL", "INSTALL": "INSTALL", "PAYMENT": "INSTALL", "GOAL": "GOAL", "PLAN": "BUDGET",
    "PERIOD": "PERIOD", "SNAPSHOT": "SETTINGS", "CONFIG": "SETTINGS", "CATEGORY": "SETTINGS", "SPLIT": "SPLIT",
    "RECUR": "RECUR", "RECURITEM": "RECUR", "STORAGE": "SYSTEM", "ARCHIVE": "SYSTEM",
}
aGROUPS = ["TRANS", "TRANSFER", "WALLET", "INSTALL", "GOAL", "BUDGET", "PERIOD", "SPLIT", "RECUR", "SETTINGS",
           "SECURITY", "SYSTEM"]

# kode -> (EN, ID)
vLABEL = {
    "TRANS_CREATED_EXPENSE": ("Added an expense", "Menambah pengeluaran"),
    "TRANS_CREATED_INCOME": ("Added an income", "Menambah pemasukan"),
    "TRANS_UPDATED": ("Edited a transaction", "Mengubah transaksi"),
    "TRANS_VOID": ("Voided a transaction", "Membatalkan transaksi"),
    "TRANSFER_SELF": ("Transferred between own wallets", "Transfer antar dompet sendiri"),
    "TRANSFER_PARTNER": ("Transferred to partner", "Transfer ke pasangan"),
    "TRANSFER_SETTLE": ("Settled a debt with partner", "Melunasi utang ke pasangan"),
    "TRANSFER_VOID": ("Voided a transfer", "Membatalkan transfer"),
    "WALLET_CREATED": ("Added a wallet", "Menambah dompet"),
    "WALLET_UPDATED": ("Edited a wallet", "Mengubah dompet"),
    "INSTALL_CREATED": ("Added an installment", "Menambah cicilan"),
    "INSTALL_UPDATED": ("Edited an installment", "Mengubah cicilan"),
    "INSTALL_CANCELLED": ("Cancelled an installment", "Membatalkan cicilan"),
    "INSTALL_CLOSE_EARLY": ("Paid off an installment early", "Melunasi cicilan lebih awal"),
    "BILL_PAID": ("Paid a bill", "Membayar tagihan"),
    "BILL_CONFIRMED": ("Confirmed a bill amount", "Mengonfirmasi nominal tagihan"),
    "BILL_UNCONFIRMED": ("Undid a bill confirmation", "Membatalkan konfirmasi tagihan"),
    "PAYMENT_VOID": ("Voided a payment", "Membatalkan pembayaran"),
    "GOAL_CREATED": ("Created a goal", "Membuat goal"),
    "GOAL_UPDATED": ("Edited a goal", "Mengubah goal"),
    "GOAL_DEPOSIT": ("Deposited to a goal", "Setor ke goal"),
    "GOAL_TRX_VOID": ("Voided a goal deposit/withdrawal", "Membatalkan setor/tarik goal"),
    "GOAL_ITEM_ADDED": ("Added a goal item", "Menambah item goal"),
    "GOAL_ITEM_UPDATED": ("Edited a goal item", "Mengubah item goal"),
    "GOAL_ITEM_DELETED": ("Deleted a goal item", "Menghapus item goal"),
    "GOAL_ITEM_STATUS": ("Changed a goal item status", "Mengubah status item goal"),
    "GOAL_ITEM_LINKED": ("Linked a payment to a goal item", "Menautkan pembayaran ke item goal"),
    "GOAL_ITEM_UNLINKED": ("Unlinked a payment from a goal item", "Melepas tautan pembayaran item goal"),
    "GOAL_ITEMS_IMPORTED": ("Imported goal items from Excel", "Import item goal dari Excel"),
    "GOAL_TERMS_SET": ("Set a payment schedule", "Mengatur jadwal bayar"),
    "GOAL_TERMS_CLEARED": ("Cleared a payment schedule", "Mengosongkan jadwal bayar"),
    "GOAL_PLAN_SAVED": ("Saved a deposit plan", "Menyimpan rencana setoran"),
    "GOAL_AGENDA_ADDED": ("Added a preparation agenda", "Menambah agenda persiapan"),
    "GOAL_AGENDA_UPDATED": ("Edited a preparation agenda", "Mengubah agenda persiapan"),
    "GOAL_AGENDA_DONE": ("Finished a preparation agenda", "Menyelesaikan agenda persiapan"),
    "GOAL_AGENDA_DELETED": ("Deleted a preparation agenda", "Menghapus agenda persiapan"),
    "PLAN_SAVED": ("Saved the period plan", "Menyimpan rencana periode"),
    "BUDGET_SAVED": ("Saved category budgets", "Menyimpan anggaran kategori"),
    "LEFTOVER_MOVED": ("Moved leftover money", "Memindahkan sisa uang"),
    "BALANCE_CHECKED": ("Checked balances (Period Closing)", "Mengecek saldo (Period Closing)"),
    "PERIOD_LOCKED": ("Closed a period", "Menutup periode"),
    "PERIOD_REOPENED": ("Reopened a period", "Membuka kembali periode"),
    "PERIOD_AUTOCLOSED": ("Period closed automatically", "Periode ditutup otomatis"),
    "PERIOD_AUTOCLOSE_OK": ("Reviewed an auto-closed period", "Meninjau periode yang ditutup otomatis"),
    "PERIOD_SHIFTED": ("Moved a period date", "Menggeser tanggal periode"),
    "SPLIT_CREATED": ("Created a split bill", "Membuat split bill"),
    "SPLIT_UPDATED": ("Edited a split bill", "Mengubah split bill"),
    "SPLIT_CONFIRMED": ("Confirmed a split bill", "Mengonfirmasi split bill"),
    "SPLIT_REJECTED": ("Rejected a split bill", "Menolak split bill"),
    "SPLIT_VOID": ("Voided a split bill", "Membatalkan split bill"),
    "SPLIT_WRITEOFF": ("Wrote off a split bill debt", "Menghapus utang split bill"),
    "SPLIT_REMINDER": ("Sent a split bill reminder", "Mengirim pengingat split bill"),
    "RECUR_CREATED": ("Added a recurring transaction", "Menambah transaksi berulang"),
    "RECUR_UPDATED": ("Edited a recurring transaction", "Mengubah transaksi berulang"),
    "RECUR_CONFIRMED": ("Confirmed a recurring item", "Mengonfirmasi transaksi berulang"),
    "RECUR_SKIPPED": ("Skipped a recurring item", "Melewati transaksi berulang"),
    "RECUR_UNDONE": ("Undid a recurring item", "Membatalkan konfirmasi transaksi berulang"),
    "CATEGORY_CREATED": ("Added a category", "Menambah kategori"),
    "CATEGORY_RENAMED": ("Renamed a category", "Mengganti nama kategori"),
    "CATEGORY_FLAG": ("Changed a category setting", "Mengubah pengaturan kategori"),
    "OTP_EMAIL_FAILED": ("Password reset email could not be sent", "Email reset password gagal dikirim"),
    "GOAL_CYCLE": ("Moved a repeating goal to its next cycle", "Memajukan goal berulang ke siklus berikutnya"),
    "GOAL_PURGED": ("Deleted a goal cancelled over 30 days ago", "Menghapus goal yang dibatalkan lebih dari 30 hari"),
    "GOAL_ARCHIVED": ("Archived a goal cancelled over 30 days ago", "Mengarsipkan goal yang dibatalkan lebih dari 30 hari"),
    "CATEGORY_DELETED": ("Deleted a category", "Menghapus kategori"),
    "CATEGORY_ACTIVATED": ("Activated a category", "Mengaktifkan kategori"),
    "CATEGORY_DEACTIVATED": ("Deactivated a category", "Menonaktifkan kategori"),
    "SETTINGS_GLOBAL": ("Changed shared settings", "Mengubah pengaturan bersama"),
    "SETTINGS_USER": ("Changed my preferences", "Mengubah preferensi"),
    "SETTINGS_APPEARANCE": ("Changed appearance", "Mengubah tampilan"),
    "SETTINGS_NOTES": ("Changed how explanations are shown", "Mengubah cara penjelasan ditampilkan"),
    "NOTIF_PREFS": ("Changed notification settings", "Mengubah pengaturan notifikasi"),
    "GO_LIVE_SET": ("Set the start date", "Mengatur tanggal mulai pakai"),
    "SETUP_FINISHED": ("Finished initial setup", "Menyelesaikan pengaturan awal"),
    "SETUP_HISTORY": ("Saved history before the start date", "Menyimpan riwayat sebelum tanggal mulai pakai"),
    "LOGIN": ("Signed in with password", "Masuk dengan password"),
    "LOGIN_PIN": ("Signed in with PIN", "Masuk dengan PIN"),
    "LOGIN_LOCKED": ("Sign-in locked (too many wrong tries)", "Login dikunci (terlalu banyak salah)"),
    "LOGOUT_ALL": ("Signed out on all devices", "Keluar dari semua perangkat"),
    "PASSWORD_CHANGED": ("Changed password", "Mengganti password"),
    "PASSWORD_RESET_OTP": ("Reset password with an email code", "Reset password dengan kode email"),
    "RESET_BY_PARTNER": ("Reset partner's password", "Reset password pasangan"),
    "OTP_SENT": ("Requested a password reset code", "Meminta kode reset password"),
    "OTP_LOCKED": ("Reset code locked (too many wrong tries)", "Kode reset dikunci (terlalu banyak salah)"),
    "PROFILE_UPDATED": ("Edited profile", "Mengubah profil"),
    "PIN_SET": ("Set a sign-in PIN", "Membuat PIN masuk"),
    "PIN_REMOVED": ("Removed the sign-in PIN", "Menghapus PIN masuk"),
    "DEVICE_TRUSTED": ("Trusted a device", "Mempercayai perangkat"),
    "DEVICE_REVOKED": ("Removed a trusted device", "Menghapus perangkat tepercaya"),
    "DEVICE_REVOKED_PIN_FAIL": ("Device removed after wrong PINs", "Perangkat dihapus karena PIN salah"),
    "NOTIF_SENT": ("Daily reminder email sent", "Email pengingat harian terkirim"),
    "NOTIF_TEST": ("Sent a test email", "Mengirim email uji"),
    "STORAGE_ALERT": ("Storage almost full", "Penyimpanan hampir penuh"),
    "STORAGE_CLEANUP": ("Cleaned up logs", "Membersihkan log"),
    "ARCHIVE_EXPORTED": ("Downloaded an archive", "Mengunduh arsip"),
    "ARCHIVE_DONE": ("Archived old data", "Mengarsipkan data lama"),
}
vPREFIX = [  # kode dinamis
    ("GOAL_WITHDRAW", ("Withdrew from a goal", "Tarik dana dari goal")),
    ("GOAL_", ("Changed a goal status", "Mengubah status goal")),
]

# kunci detail yang ditampilkan di ringkasan, urut
aSUMMARY = ["Name", "Category", "Amount", "Fee", "Wallets", "From", "To", "Date", "Period", "Reason", "Status", "Note",
            "Title", "Items"]
vKEY_LABEL = {
    "Name": ("", ""), "Category": ("", ""), "Amount": ("", ""), "Fee": ("fee", "biaya"), "Wallets": ("", ""),
    "From": ("from", "dari"), "To": ("to", "ke"), "Date": ("", ""), "Period": ("period", "periode"),
    "Reason": ("reason", "alasan"), "Status": ("status", "status"), "Note": ("", ""), "Title": ("", ""),
    "Items": ("items", "item"),
}


def _label(sAction: str, sLang: str) -> str:
    i = 1 if sLang == "ID" else 0
    if sAction in vLABEL:
        return vLABEL[sAction][i]
    for sPre, v in vPREFIX:
        if sAction.startswith(sPre):
            return v[i]
    return sAction.replace("_", " ").capitalize()


def _rp(v) -> str:
    try:
        return "Rp " + f"{to_dec(v):,.0f}".replace(",", ".")
    except Exception:  # noqa: BLE001
        return str(v)


def _summary(sDetail: str | None, sLang: str) -> str:
    if not sDetail:
        return ""
    try:
        v = json.loads(sDetail)
    except ValueError:
        return sDetail[:140]
    if not isinstance(v, dict):
        return ""
    aOut = []
    for k in aSUMMARY:
        x = v.get(k)
        if x in (None, "", [], {}) or isinstance(x, bool):
            continue
        if isinstance(x, (int, float)) and k in ("To", "From"):
            continue  # id pengguna/dompet: tidak bermakna bagi pembaca
        if k in ("Amount", "Fee"):
            if k == "Fee" and str(x) in ("0", "0.00"):
                continue
            x = _rp(x)
        elif isinstance(x, list):
            x = ", ".join(str(y) for y in x if not isinstance(y, (list, dict)))[:60]
            if not x:
                continue
        elif isinstance(x, dict):
            continue
        sPre = vKEY_LABEL.get(k, ("", ""))[1 if sLang == "ID" else 0]
        aOut.append(f"{sPre} {x}".strip())
    return " · ".join(aOut)[:160]


def view(pDb, pUser: dict, sWho: str, sGroup: str, sQuery: str, nDays: int, nPage: int, nSize: int) -> dict:
    sLang = vLangCtx.get()
    vPartner = partner_of(pDb, pUser)
    iMe, iPartner = pUser["IUSERID"], (vPartner or {}).get("IUSERID")
    vNames = {iMe: pUser.get("VDISPNAME") or pUser["VUSERNAME"]}
    if vPartner:
        vNames[iPartner] = vPartner.get("VDISPNAME") or vPartner["VUSERNAME"]
    vWho = {"ALL": [iMe, iPartner, None], "ME": [iMe], "PARTNER": [iPartner], "SYSTEM": [None]}
    if sWho not in vWho:
        raise TxnError(422, "Unknown filter")
    vQ = {"IACTORID": {"$in": [x for x in vWho[sWho] if x is not None or sWho in ("ALL", "SYSTEM")]}}
    if sWho == "PARTNER" and not iPartner:
        vQ = {"IACTORID": -1}
    if sGroup:
        if sGroup not in aGROUPS:
            raise TxnError(422, "Unknown filter")
        vQ["VENTITY"] = {"$in": [e for e, g in vGROUP_OF.items() if g == sGroup]}
    if nDays:
        vQ["DLOGDT"] = {"$gte": now_utc() - timedelta(days=nDays)}
    sQuery = (sQuery or "").strip()[:60]
    if sQuery:
        # cari di kode & detail, plus kode aktivitas yang labelnya cocok dengan kata kunci (bahasa mana pun)
        sRe = re.escape(sQuery)
        aCodes = [k for k, v in vLABEL.items() if sQuery.lower() in v[0].lower() or sQuery.lower() in v[1].lower()]
        vQ["$or"] = [{"VACTION": {"$regex": sRe, "$options": "i"}}, {"VDETAIL": {"$regex": sRe, "$options": "i"}},
                     {"VACTION": {"$in": aCodes}}]
    nSize = max(5, min(100, nSize))
    nTotal = pDb[sCOL].count_documents(vQ)
    nPage = max(1, min(nPage, max(1, -(-nTotal // nSize))))
    aRows = list(pDb[sCOL].find(vQ).sort([("DLOGDT", -1), ("IAUDITID", -1)]).skip((nPage - 1) * nSize).limit(nSize))
    return {
        "Total": nTotal, "Page": nPage, "Size": nSize, "Groups": aGROUPS,
        "HasPartner": bool(iPartner),
        "Rows": [{
            "Id": v["IAUDITID"], "Time": to_wib(v["DLOGDT"]).isoformat(),
            "Who": "SYSTEM" if v.get("IACTORID") is None else ("ME" if v["IACTORID"] == iMe else "PARTNER"),
            "WhoName": vNames.get(v.get("IACTORID"), ""), "Action": v["VACTION"],
            "Group": vGROUP_OF.get(v.get("VENTITY"), "SYSTEM"), "Label": _label(v["VACTION"], sLang),
            "Summary": _summary(v.get("VDETAIL"), sLang),
            "Detail": v.get("VDETAIL") if v.get("VACTION") not in ("LOGIN", "LOGIN_PIN", "OTP_SENT") else None,
        } for v in aRows],
    }
