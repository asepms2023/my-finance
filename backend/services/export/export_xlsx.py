# =========================
# EXPORT EXCEL - menulis laporan periode ke .xlsx (XlsxWriter, di memori)
# Angka disimpan sebagai angka (bisa dijumlah/di-filter di Excel), format Rupiah tanpa desimal.
# =========================
import io
from datetime import datetime

import xlsxwriter

from core.timeutil import now_wib, today_wib

sNAVY, sGREY = "#1e3a5f", "#f1f5f9"
vSUMMARY_ROWS = [
    # Bahasa sehari-hari (mudah dipahami orang awam). "Money at end of period" diganti "Money as of <tanggal>"
    # untuk periode yang masih berjalan (DRAFT).
    ("Money at end of period", None),
    ("Cash", "MCASH"),
    ("Bank / e-wallet", "MCASHLESS"),
    ("Total money", "MTOTAL"),
    ("  of which set aside in savings", "MGOALBAL"),
    ("Debts still to pay (installments + cards)", "MDEBTOUT"),
    ("Net worth (money − debts)", "MNET"),
    ("This period", None),
    ("Income", "MINCOME"),
    ("Sent to / received from partner", "MPARTNERNET"),
    ("Everyday spending", "MROUTEXP"),
    ("Spending limit (Expense Cap)", "MEXPCAP"),
    ("Installments paid", "MDEBTEXP"),
    ("Savings target", "MSAVETGT"),
    ("Put into savings", "MSAVEIN"),
    ("Used from savings (planned)", "MSAVEUSED"),
]


class _Book:
    def __init__(self, pBuf):
        self.wb = xlsxwriter.Workbook(pBuf, {"in_memory": True, "default_date_format": "dd mmm yyyy",
                                                "strings_to_formulas": False})  # teks "=..." dari catatan tidak dijalankan sebagai rumus
        f = self.wb.add_format
        self.title = f({"bold": True, "font_size": 14, "font_color": sNAVY})
        self.sub = f({"font_color": "#64748b"})
        self.draft = f({"bold": True, "font_color": "#b45309"})
        self.head = f(
            {"bold": True, "bg_color": sNAVY, "font_color": "#ffffff", "border": 1, "border_color": "#cbd5e1"}
        )
        self.sect = f({"bold": True, "bg_color": sGREY})
        self.rp = f({"num_format": "#,##0;[Red]-#,##0"})
        self.rpb = f({"num_format": "#,##0;[Red]-#,##0", "bold": True, "top": 1})
        self.pct = f({"num_format": "0%"})
        self.date = f({"num_format": "dd mmm yyyy"})
        self.widths = {}  # (sheet, kolom) -> lebar terbesar (beberapa tabel dalam satu sheet)

    def width(self, ws, pCol: int, pWidth: int) -> None:
        nW = max(self.widths.get((ws.name, pCol), 0), pWidth)
        self.widths[(ws.name, pCol)] = nW
        ws.set_column(pCol, pCol, nW)

    def sheet(self, pName: str, pRep: dict, pTitle: str):
        ws = self.wb.add_worksheet(pName)
        ws.set_landscape()  # cetak: mendatar, muat 1 halaman lebar
        ws.fit_to_pages(1, 0)
        ws.set_paper(9)  # A4
        ws.write(0, 0, f"{pTitle} · {pRep['Label']}", self.title)
        ws.write(
            1,
            0,
            f"{pRep['Start']:%d %b %Y} – {pRep['End']:%d %b %Y} · status {pRep['Status']}"
            f" · exported {now_wib():%d %b %Y %H:%M} WIB",
            self.sub,
        )
        if pRep["Draft"]:
            ws.write(2, 0, "DRAFT: this period is still open, numbers can still change.", self.draft)
        return ws

    def table(self, ws, pRow: int, pCols: list[tuple], pRows: list[dict], pTotals: tuple = ()) -> int:
        """pCols: (judul, key, lebar, jenis 'rp'|'date'|'pct'|''). Mengembalikan baris kosong berikutnya."""
        for k, (sHead, _, nWidth, _) in enumerate(pCols):
            ws.write(pRow, k, sHead, self.head)
            self.width(ws, k, nWidth)
        if not pRows:
            ws.write(pRow + 1, 0, "(none)", self.sub)
            return pRow + 3
        for r, v in enumerate(pRows, start=pRow + 1):
            for k, (_, sKey, _, sKind) in enumerate(pCols):
                x = v.get(sKey)
                if x is None or x == "":
                    ws.write_blank(r, k, None)
                elif sKind == "rp":
                    ws.write_number(r, k, float(x), self.rp)
                elif sKind == "pct":
                    ws.write_number(r, k, float(x), self.pct)
                elif sKind == "date":
                    ws.write_datetime(r, k, datetime(x.year, x.month, x.day), self.date)
                else:
                    ws.write(r, k, x)
        nLast = pRow + len(pRows)
        if pTotals:
            ws.write(nLast + 1, 0, "Total", self.rpb)
            for k, (_, sKey, _, _) in enumerate(pCols):
                if sKey in pTotals:
                    sCol = xlsxwriter.utility.xl_col_to_name(k)
                    # nilai hasil ikut ditulis agar preview HP / viewer yang tidak menghitung rumus tidak tampil 0
                    nSum = sum(float(v.get(sKey) or 0) for v in pRows)
                    ws.write_formula(nLast + 1, k, f"=SUM({sCol}{pRow + 2}:{sCol}{nLast + 1})", self.rpb, nSum)
        if pRow <= 5:  # filter & baris judul beku hanya untuk tabel pertama di sheet
            ws.autofilter(pRow, 0, nLast, len(pCols) - 1)
            ws.freeze_panes(pRow + 1, 0)
        return nLast + 3


def build(pRep: dict) -> bytes:
    vBuf = io.BytesIO()
    b = _Book(vBuf)

    # Summary: baris = angka, kolom = Asep / Anti / Kita
    ws = b.sheet("Summary", pRep, "myfinaa · Summary")
    nRow = 4
    ws.write(nRow, 0, "", b.head)
    ws.set_column(0, 0, 36)
    for k, v in enumerate(pRep["Summary"], start=1):
        ws.write(nRow, k, v["Name"], b.head)
        ws.set_column(k, k, 18)
    for sLabel, sKey in vSUMMARY_ROWS:
        nRow += 1
        if sKey is None and sLabel.startswith("Money at end") and pRep["Draft"]:
            sLabel = f"Money as of {today_wib():%d %b %Y} (period still open)"
        if sKey is None:
            ws.write(nRow, 0, sLabel, b.sect)
            for k in range(1, len(pRep["Summary"]) + 1):
                ws.write_blank(nRow, k, None, b.sect)
            continue
        ws.write(nRow, 0, sLabel)
        for k, v in enumerate(pRep["Summary"], start=1):
            dVal = v.get(sKey)
            if sKey == "MSAVEIN" and not v.get("HasSaveIn"):  # snapshot lama: hanya ada angka bersih
                dVal = v.get("MSAVEACT")
            ws.write_number(nRow, k, float(dVal or 0), b.rpb if sKey in ("MTOTAL", "MNET") else b.rp)

    ws = b.sheet("Transactions", pRep, "Income & Expense")
    b.table(
        ws,
        4,
        [
            ("Date", "Date", 12, "date"),
            ("Owner", "Owner", 14, ""),
            ("Type", "Type", 16, ""),
            ("Category", "Category", 20, ""),
            ("Wallet", "Wallet", 16, ""),
            ("Source", "Source", 22, ""),
            ("Money in", "In", 15, "rp"),
            ("Money out", "Out", 15, "rp"),
            ("One-off", "OneOff", 9, ""),
            ("For goal", "ForGoal", 18, ""),
            ("Note", "Note", 40, ""),
        ],
        pRep["Transactions"],
        ("In", "Out"),
    )

    ws = b.sheet("Transfers", pRep, "Transfers")
    b.table(
        ws,
        4,
        [
            ("Date", "Date", 12, "date"),
            ("Type", "Type", 20, ""),
            ("From", "From", 26, ""),
            ("To", "To", 26, ""),
            ("Amount", "Amount", 15, "rp"),
            ("Fee", "Fee", 10, "rp"),
            ("Note", "Note", 40, ""),
        ],
        pRep["Transfers"],
        ("Amount", "Fee"),
    )

    ws = b.sheet("Installments", pRep, "Installments & Payments")
    ws.write(4, 0, "Bills due in this period", b.sect)
    nNext = b.table(
        ws,
        5,
        [
            ("Due", "Due", 12, "date"),
            ("Owner", "Owner", 14, ""),
            ("Installment", "Installment", 24, ""),
            ("Card", "Card", 14, ""),
            ("Bill", "Amount", 15, "rp"),
            ("Amount confirmed", "Confirmed", 12, ""),
            ("Paid", "Paid", 15, "rp"),
            ("Left", "Left", 15, "rp"),
            ("Status", "Status", 12, ""),
        ],
        pRep["Bills"],
        ("Amount", "Paid", "Left"),
    )
    ws.write(nNext, 0, "Payments made in this period", b.sect)
    b.table(
        ws,
        nNext + 1,
        [
            ("Date", "Date", 12, "date"),
            ("Owner", "Owner", 14, ""),
            ("Installment", "Installment", 24, ""),
            ("Wallet", "Wallet", 15, ""),
            ("Amount", "Amount", 15, "rp"),
            ("Note", "Note", 12, ""),
        ],
        pRep["Payments"],
        ("Amount",),
    )

    ws = b.sheet("Savings Goals", pRep, "Savings Goals")
    ws.write(4, 0, "Goals (saved = balance at end of period)", b.sect)
    nNext = b.table(
        ws,
        5,
        [
            ("Goal", "Goal", 24, ""),
            ("Scope", "Scope", 28, ""),
            ("Target", "Target", 15, "rp"),
            ("Saved", "Saved", 15, "rp"),
            ("Progress", "Progress", 10, "pct"),
            ("Deadline", "Deadline", 11, ""),
            ("Repeats", "Repeats", 15, ""),
            ("Emergency fund", "Emergency fund", 15, ""),
            ("Status", "Status", 11, ""),
        ],
        pRep["Goals"],
        ("Target", "Saved"),
    )
    ws.write(nNext, 0, "Deposits & withdrawals in this period", b.sect)
    b.table(
        ws,
        nNext + 1,
        [
            ("Date", "Date", 12, "date"),
            ("Goal", "Goal", 24, ""),
            ("By", "By", 14, ""),
            ("Action", "Action", 18, ""),
            ("Kept in", "Kept in", 14, ""),
            ("In", "In", 15, "rp"),
            ("Out", "Out", 15, "rp"),
            ("Note", "Note", 30, ""),
        ],
        pRep["GoalMoves"],
        ("In", "Out"),
    )

    ws = b.sheet("Plan vs Actual", pRep, "Plan vs Actual")
    aPlan = [
        dict(v, Diff=(v["Actual"] - v["Plan"]) if v["Plan"] is not None and v["Actual"] is not None else None)
        for v in pRep["Plan"]
    ]
    nNext = b.table(
        ws,
        4,
        [
            ("Person", "Person", 14, ""),
            ("Item", "Item", 30, ""),
            ("Plan", "Plan", 16, "rp"),
            ("Actual", "Actual", 16, "rp"),
            ("Actual − plan", "Diff", 16, "rp"),
        ],
        aPlan,
    )
    ws.write(nNext, 0, "Category budgets", b.sect)
    aCats = [dict(v, Left=(v["Budget"] - v["Spent"]) if v["Budget"] is not None else None) for v in pRep["Categories"]]
    b.table(
        ws,
        nNext + 1,
        [
            ("Person", "Person", 14, ""),
            ("Category", "Category", 30, ""),
            ("Budget", "Budget", 16, "rp"),
            ("Spent", "Spent", 16, "rp"),
            ("Left", "Left", 16, "rp"),
        ],
        aCats,
        ("Spent",),
    )

    b.wb.close()
    return vBuf.getvalue()


def file_name(pRep: dict) -> str:
    """Contoh: myfinaa_Nov26Dec26.xlsx (periode sudah ditutup), myfinaa_Nov26Dec26_DRAFT.xlsx (masih OPEN).
    Akhiran DRAFT dipertahankan agar file sementara tidak tertukar dengan laporan final periode yang sama."""
    sPeriod = pRep["Start"].strftime("%b%y") + pRep["End"].strftime("%b%y")
    return f"myfinaa_{sPeriod}{'_DRAFT' if pRep['Draft'] else ''}.xlsx"
