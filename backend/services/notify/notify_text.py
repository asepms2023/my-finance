# =========================
# TEKS NOTIFIKASI DUA BAHASA
# Notifikasi disimpan sebagai kode + data (OPARAMS), bukan kalimat jadi, supaya lonceng ikut bahasa tampilan
# saat bahasa diganti, dan email bisa memuat versi Indonesia + Inggris dari sumber yang sama.
# Nama data: awalan M = nominal (string desimal), D = tanggal ISO; selain itu ditampilkan apa adanya.
# =========================
from datetime import date
from decimal import Decimal

aMON_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
aMON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

# Kode: (tingkat, judul ID, teks ID, judul EN, teks EN). Tingkat: danger | warn | info
vT = {
    "BILL_DUE": ("warn", "Cicilan segera jatuh tempo", "{Name} {Seq} · jatuh tempo {DDue} · {MAmt}",
                 "Installment due soon", "{Name} {Seq} · due {DDue} · {MAmt}"),
    "BILL_EST": ("warn", "Cicilan segera jatuh tempo",
                 "{Name} {Seq} · jatuh tempo {DDue} · sekitar {MAmt} (konfirmasi nominalnya)",
                 "Installment due soon", "{Name} {Seq} · due {DDue} · about {MAmt} (confirm the amount)"),
    "BILL_LATE": ("danger", "Cicilan terlambat", "{Name} {Seq} · terlambat sejak {DDue} · {MAmt}",
                  "Installment overdue", "{Name} {Seq} · overdue since {DDue} · {MAmt}"),
    "CARD_DUE": ("warn", "Tagihan kartu kredit", "{Name} · jatuh tempo {DDue} · {MAmt}",
                 "Credit card bill", "{Name} · due {DDue} · {MAmt}"),
    "RECUR_DUE": ("info", "Transaksi berulang perlu dikonfirmasi", "{Name} · {DDue} · {MAmt} · konfirmasi atau lewati",
                  "Recurring item to confirm", "{Name} · {DDue} · {MAmt} · confirm or skip"),
    "RECUR_LATE": ("warn", "Transaksi berulang belum dikonfirmasi",
                   "{Name} · jatuh tempo {DDue} · {MAmt} · belum dikonfirmasi atau dilewati",
                   "Recurring item still to confirm", "{Name} · due {DDue} · {MAmt} · not confirmed or skipped yet"),
    "CLOSE_ENDED": ("info", "Periode sudah berakhir",
                    "{Label} sudah berakhir. Cek saldo dompet lalu tutup periodenya (ditutup otomatis {DAuto}).",
                    "Period has ended",
                    "{Label} has ended. Check your wallet balances and close it (it closes automatically on {DAuto})."),
    "CLOSE_LAST": ("warn", "Hari terakhir Period Closing",
                   "{Label} akan ditutup otomatis besok pagi.",
                   "Last day for Period Closing", "{Label} will be closed automatically tomorrow morning."),
    "CLOSE_AUTO": ("warn", "Periode ditutup otomatis",
                   "{Label} ditutup otomatis tanpa cek saldo. Buka untuk meninjau, atau buka kembali untuk memperbaiki.",
                   "Period closed automatically",
                   "{Label} was closed automatically; balances were not checked. Open it to review, or reopen it to correct."),
    "TERM_SOON": ("warn", "Termin bayar segera jatuh tempo",
                  "{Goal}: {Name} jatuh tempo {DDue} (H-{Days}) · sisa {MAmt}",
                  "Payment term due soon", "{Goal}: {Name} due {DDue} (D-{Days}) · {MAmt} left"),
    "TERM_TODAY": ("warn", "Termin bayar jatuh tempo hari ini", "{Goal}: {Name} jatuh tempo hari ini · sisa {MAmt}",
                   "Payment term due today", "{Goal}: {Name} is due today · {MAmt} left"),
    "TERM_LATE": ("danger", "Termin bayar terlambat", "{Goal}: {Name} terlambat sejak {DDue} · sisa {MAmt}",
                  "Payment term overdue", "{Goal}: {Name} has been overdue since {DDue} · {MAmt} left"),
    "AGENDA_SOON": ("warn", "Agenda segera jatuh tempo", "{Goal}: {Title} · target {DDue} (H-{Days})",
                    "Agenda due soon", "{Goal}: {Title} · due {DDue} (D-{Days})"),
    "AGENDA_TODAY": ("warn", "Agenda jatuh tempo hari ini", "{Goal}: {Title} · target hari ini",
                     "Agenda due today", "{Goal}: {Title} · due today"),
    "AGENDA_LATE": ("danger", "Agenda terlambat", "{Goal}: {Title} · terlambat sejak {DDue}",
                    "Agenda overdue", "{Goal}: {Title} · overdue since {DDue}"),
    "SETOR_SHORT": ("danger", "Dana kurang",
                    "{Goal}: dana kurang {MShort} di {Label}. Terbesar: {Item} {MAmt} jatuh tempo {DDue}.",
                    "Money short", "{Goal}: {MShort} short in {Label}. Largest: {Item} {MAmt} due {DDue}."),
    "SETOR_SHORT_NOITEM": ("danger", "Dana kurang", "{Goal}: dana kurang {MShort} di {Label}.",
                           "Money short", "{Goal}: {MShort} short in {Label}."),
    "CAP_80": ("warn", "Batas belanja hampir habis",
               "{Label}: batas belanja sudah terpakai {Pct}% ({MSpent} dari {MCap}).",
               "Spending limit almost used up", "{Label}: {Pct}% of your spending limit is used ({MSpent} of {MCap})."),
    "CAP_OVER": ("danger", "Batas belanja terlewati", "{Label}: pengeluaran melewati batas belanja sebesar {MOver}.",
                 "Spending limit exceeded", "{Label}: spending is {MOver} over your spending limit."),
    "SPLIT_CONFIRM": ("info", "Split bill baru dari pasangan",
                      "{Who} mencatat split bill {Cat} ({DDate}). Bagianmu {MAmt}, perlu dikonfirmasi.",
                      "New split bill from your partner",
                      "{Who} recorded a split bill for {Cat} ({DDate}). Your share is {MAmt}; please confirm it."),
    "SPLIT_AUTO": ("info", "Split bill baru dari pasangan",
                   "{Who} membayar penuh {Cat} ({DDate}). Bagianmu {MAmt} sudah dicatat sebagai utang ke {Who}.",
                   "New split bill from your partner",
                   "{Who} paid the full {Cat} bill ({DDate}). Your share of {MAmt} is recorded as owed to {Who}."),
    "TRF_IN": ("info", "Transfer masuk dari pasangan", "{Who} mentransfer {MAmt} ke {Wallet} ({DDate}).",
               "Transfer from your partner", "{Who} sent {MAmt} to {Wallet} ({DDate})."),
    "SPLIT_REMIND": ("warn", "Pengingat split bill",
                     "{Who} mengingatkan split bill: {Pending} perlu dikonfirmasi, utang belum dibayar {MOwed}.",
                     "Split bill reminder",
                     "{Who} sent a split bill reminder: {Pending} to confirm, {MOwed} not paid back yet."),
    "STORAGE_HIGH": ("warn", "Penyimpanan hampir penuh",
                     "Database myfinaa terpakai {Pct}% ({Used}). Saat 100%, transaksi baru tidak bisa disimpan.",
                     "Storage almost full",
                     "The myfinaa database is {Pct}% full ({Used}). At 100%, new transactions can no longer be saved."),
    "ARCHIVE_DONE": ("info", "Data lama diarsipkan",
                     "{Who} mengarsipkan data lama di {Db}. Periode: {Range}. Data dihapus: {Removed}. Penyimpanan sekarang: {Used}. "
                     "Saldo, goal, cicilan dan laporan periode yang disimpan tidak berubah; periode yang diarsipkan hanya ada di ZIP yang diunduh. Perlu dicek: {Warn}",
                     "Old data archived",
                     "{Who} archived old data on {Db}. Periods: {Range}. Records removed: {Removed}. Storage now: {Used}. "
                     "Balances, goals, installments and reports for the kept periods are unchanged; the archived periods are only in the downloaded ZIP. Please check: {Warn}"),
    "SEC_LOGIN": ("danger", "Login baru ke akunmu",
                  "Ada login dengan password dari {Device} (IP {Ip}) pada {Time}. Bukan kamu? Segera ganti password.",
                  "New sign-in to your account",
                  "Someone signed in with your password from {Device} (IP {Ip}) at {Time}. Not you? Change your password now."),
    "SEC_PWD_SELF": ("danger", "Password diubah", "Password akunmu diubah pada {Time}. Bukan kamu? Segera hubungi pasangan untuk reset.",
                     "Password changed", "Your password was changed at {Time}. Not you? Ask your partner to reset it now."),
    "SEC_PWD_RESET": ("danger", "Password direset", "Password akunmu direset lewat kode email pada {Time}.",
                      "Password reset", "Your password was reset with an email code at {Time}."),
    "SEC_PWD_PARTNER": ("danger", "Password direset pasangan",
                        "{Who} membuat password sementara untuk akunmu pada {Time}.",
                        "Password reset by your partner", "{Who} created a temporary password for your account at {Time}."),
}

vGROUP_TITLE = {
    "BILLS": ("Tagihan", "Bills"), "GOALS": ("Savings Goals", "Savings Goals"),
    "BUDGET": ("Budget & periode", "Budget & periods"), "PARTNER": ("Pasangan", "Partner"),
    "SYSTEM": ("Sistem & keamanan", "System & security"),
}


def money(pVal, sLang: str) -> str:
    try:
        d = Decimal(str(pVal))
    except Exception:  # noqa: BLE001
        return str(pVal)
    return "Rp " + f"{d:,.0f}".replace(",", ".")  # sama dengan tampilan aplikasi (titik) di kedua bahasa


def fdate(pVal, sLang: str) -> str:
    try:
        d = date.fromisoformat(str(pVal)[:10])
    except ValueError:
        return str(pVal)
    return f"{d.day:02d} {(aMON_ID if sLang == 'ID' else aMON_EN)[d.month - 1]} {d.year}"


def plabel(pVal, sLang: str) -> str:
    a = str(pVal).split(" ")
    for aFrom in (aMON_EN, aMON_ID):
        if a and a[0] in aFrom:
            a[0] = (aMON_ID if sLang == "ID" else aMON_EN)[aFrom.index(a[0])]
            break
    return " ".join(a)


class _Safe(dict):
    def __missing__(self, sKey):
        return "-"


def render(sCode: str, pParams: dict, sLang: str) -> tuple[str, str, str]:
    """-> (tingkat, judul, teks) dalam bahasa sLang ("ID" / "EN")."""
    vX = vT.get(sCode)
    if not vX:
        return "info", sCode, ""
    vP = _Safe()
    for k, v in (pParams or {}).items():
        if v is None:
            vP[k] = "-"
        elif k.startswith("M"):
            vP[k] = money(v, sLang)
        elif k.startswith("D"):
            vP[k] = fdate(v, sLang)
        elif k == "Label":  # label periode "Dec 2026" -> "Des 2026" (dan sebaliknya)
            vP[k] = plabel(v, sLang)
        else:
            vP[k] = v
    sSev, sTi, sTx, sTe, sXe = vX
    return (sSev, sTi.format_map(vP), sTx.format_map(vP)) if sLang == "ID" else (sSev, sTe.format_map(vP), sXe.format_map(vP))
