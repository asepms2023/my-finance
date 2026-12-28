# =========================
# GOAL - ekspor rincian anggaran (+ sheet Setoran) ke Excel
# Dipecah dari goal_import.py (< 350 baris per file)
# =========================
import io
import re
from decimal import Decimal
from services.goal import goal_items as gi


# ---------- export ----------
def export(pDb, pUser: dict, pGoalId: int) -> tuple[bytes, str]:
    import xlsxwriter  # noqa: PLC0415

    v = gi.tree(pDb, pUser, pGoalId)
    aPeople = v["People"]
    sWho = f"Ditanggung {aPeople[0]['Name']} %" if len(aPeople) > 1 else None
    aCols = ["Pos", "Kelompok", "Jenis", "Item", "Anggaran", "Estimasi", "Harga deal", "Status"]
    aCols += [sWho] if sWho else []
    aCols += ["Link 1", "Link 2", "Link 3", "Catatan", "Dibayar", "Sisa bayar", "Status bayar"]
    vStat = {"PLAN": "Rencana", "DONE": "Selesai", "CANCELLED": "Batal"}
    vPay = {"None": "Belum", "Partial": "Sebagian", "Paid": "Lunas", "Cancelled": "Batal"}
    aRows = []

    def walk(aList, aAnc):
        for n in aList:
            if n["Children"]:
                walk(n["Children"], [*aAnc, n])
                continue
            vPos = aAnc[0] if aAnc else n
            vGrp = next((x for x in reversed(aAnc) if x["Kind"] == "GROUP"), None)
            sJenis = n.get("Jenis") or (vGrp or {}).get("Jenis") or ""
            r = [vPos["Name"], vGrp["Name"] if vGrp else "", sJenis, n["Name"] if n is not vPos else "",
                 n["Budget"], n.get("Estimate"), n.get("Deal"), vStat.get(n["Status"], n["Status"])]
            if sWho:
                # hanya kalau diatur sendiri di item ini; kosong = ikut pos / goal (supaya impor ulang tidak mengunci persen)
                vSplit = n.get("Split")
                r.append(vSplit.get(str(aPeople[0]["UserId"])) if vSplit else None)
            aL = (n.get("Links") or []) + ["", "", ""]
            r += aL[:3] + [n.get("Note") or "", n["Paid"], n["Remaining"], vPay.get(n["PayStatus"], n["PayStatus"])]
            aRows.append(r)

    walk(v["Items"], [])
    bio = io.BytesIO()
    wb = xlsxwriter.Workbook(bio, {"in_memory": True, "strings_to_formulas": False})  # cegah injeksi rumus Excel
    fH = wb.add_format({"bold": True, "bg_color": "#E7F3EE", "font_color": "#065F46", "border": 1, "border_color": "#CBD5E1"})
    fHc = wb.add_format({"bold": True, "bg_color": "#F1F5F9", "font_color": "#64748B", "border": 1, "border_color": "#CBD5E1"})
    fM = wb.add_format({"num_format": "#,##0"})
    ws = wb.add_worksheet("Item")
    nCalc = len(aCols) - 3
    for i, s in enumerate(aCols):
        ws.write(0, i, s, fHc if i >= nCalc else fH)
    for j, r in enumerate(aRows, start=1):
        for i, x in enumerate(r):
            if x is None or x == "":
                continue
            if isinstance(x, (int, float, Decimal)) and aCols[i] not in (sWho,):
                ws.write_number(j, i, float(x), fM)
            else:
                ws.write(j, i, x)
    ws.freeze_panes(1, 4)
    for i, w in enumerate([22, 22, 14, 26, 14, 14, 14, 10] + ([14] if sWho else []) + [28, 20, 20, 26, 14, 14, 12]):
        ws.set_column(i, i, w)
    ws.autofilter(0, 0, max(1, len(aRows)), len(aCols) - 1)
    _setoran_sheet(pDb, pUser, pGoalId, wb, fH, fM)
    wp = wb.add_worksheet("Petunjuk")
    for i, s in enumerate([
        f"Anggaran goal: {v['Name']}",
        "1 baris = 1 item. Kolom Item kosong = pos tanpa rincian. Kelompok kosong = item langsung di pos.",
        "Angka boleh ditulis 1.250.000 / 1250000 / 1,25 jt. Status: Rencana / Selesai / Batal.",
        (f"{sWho}: persen yang ditanggung {aPeople[0]['Name']} (sisanya pasangan). Boleh 70, 70/30, atau nama "
         f"(= ditanggung sendiri). Kosong = ikut pos / goal." if sWho else ""),
        "Kolom abu-abu (Dibayar, Sisa bayar, Status bayar) hasil hitungan: diabaikan saat diimpor ulang.",
        "Import ulang lewat Savings Goals > goal ini > Import Excel. Baris dicocokkan lewat Pos > Kelompok > Item;",
        "yang cocok diperbarui, yang baru ditambahkan, yang tidak ada di file TIDAK dihapus. Pembayaran tidak diimpor.",
    ]):
        if s:
            wp.write(i, 0, s)
    wp.set_column(0, 0, 110)
    wb.close()
    sSafe = re.sub(r"[^A-Za-z0-9]+", "_", v["Name"]).strip("_")[:40] or "goal"
    return bio.getvalue(), f"anggaran_{sSafe}.xlsx"


def _setoran_sheet(pDb, pUser: dict, pGoalId: int, wb, fH, fM) -> None:
    """Sheet Setoran (hasil hitungan, tidak diimpor): rencana dana per periode vs jatuh tempo."""
    from services.goal import goal_setoran as gp  # noqa: PLC0415
    v = gp.view(pDb, pUser, pGoalId)
    fR = wb.add_format({"num_format": "#,##0", "font_color": "#DC2626", "bold": True})
    ws = wb.add_worksheet("Setoran")
    aCols = ["Periode", "Rencana dana", "Catatan", "Jatuh tempo", "Rincian jatuh tempo", "Dana tersedia", "Sisa berjalan", "Status"]
    for i, s in enumerate(aCols):
        ws.write(0, i, s, fH)
    for j, r in enumerate(v["Rows"], start=1):
        ws.write(j, 0, r["Label"] + (" (berjalan)" if r["Kind"] == "current" else " (Hari-H)" if r["Kind"] == "event" else ""))
        if r["Plan"] is not None:
            ws.write_number(j, 1, float(r["Plan"]), fM)
        if r["Note"]:
            ws.write(j, 2, r["Note"])
        ws.write_number(j, 3, float(r["Due"]), fM)
        ws.write(j, 4, "; ".join(f"{i['Name']} {i['Amount']:,}".replace(",", ".") for i in r["Items"]))
        ws.write_number(j, 5, float(r["Funds"]), fM)
        ws.write_number(j, 6, float(r["Running"]), fR if r["Running"] < 0 else fM)
        ws.write(j, 7, f"Kurang {-r['Running']:,}".replace(",", ".") if r["Running"] < 0 else "Aman")
    for i, w in enumerate([20, 16, 18, 16, 60, 16, 16, 18]):
        ws.set_column(i, i, w)
    ws.freeze_panes(1, 1)
