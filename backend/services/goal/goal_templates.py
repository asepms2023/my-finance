# =========================
# TEMPLATE EXCEL GOAL (kosong + 3 contoh dummy)
# Semua isi contoh adalah data karangan (bukan data pengguna mana pun) dan dibulatkan.
# File dibuat saat diminta dengan judul kolom yang PERSIS dikenali importer (goal_import_words / goal_agenda_words),
# jadi saat diunggah lagi kolomnya langsung cocok. Tanggal agenda dihitung mundur dari Hari-H goal
# (belum ada Hari-H: anggap 12 bulan dari hari ini).
# Mode demo: template tetap bisa dipakai di aplikasi (server membaca isinya langsung), tapi filenya tidak bisa diunduh.
# =========================
import base64
import io
from datetime import date, timedelta

from core.timeutil import today_wib, wib_date

aBUDGET_COLS = ["Pos", "Kelompok", "Item", "Jenis", "Anggaran", "Estimasi", "Harga deal", "Ditanggung", "Status",
                "Link", "Catatan"]
aAGENDA_COLS = ["Agenda", "Mulai", "Target tanggal", "Tanggal selesai", "Status", "PIC", "Item anggaran", "Catatan"]

# baris: (pos, kelompok, item, anggaran, catatan)
_WEDDING = [
    ("Akad & administrasi", "", "Biaya pencatatan nikah", 600_000, ""),
    ("Akad & administrasi", "", "Dokumen & legalisir", 300_000, ""),
    ("Akad & administrasi", "", "Kursus pra-nikah", 250_000, ""),
    ("Gedung & dekorasi", "", "Sewa gedung", 18_000_000, "contoh: gedung serbaguna, 1 hari"),
    ("Gedung & dekorasi", "", "Dekorasi pelaminan", 8_000_000, ""),
    ("Gedung & dekorasi", "", "Sound system & MC", 3_000_000, ""),
    ("Konsumsi tamu", "", "Prasmanan", 20_000_000, "contoh: 400 porsi"),
    ("Konsumsi tamu", "", "Stan makanan tambahan", 3_000_000, ""),
    ("Konsumsi tamu", "", "Air mineral & kudapan", 2_000_000, ""),
    ("Pakaian & tata rias", "Pakaian pengantin", "Busana akad", 2_500_000, ""),
    ("Pakaian & tata rias", "Pakaian pengantin", "Busana resepsi", 3_000_000, ""),
    ("Pakaian & tata rias", "", "Tata rias", 2_000_000, ""),
    ("Pakaian & tata rias", "", "Seragam keluarga", 1_500_000, ""),
    ("Foto & video", "", "Paket foto & video hari-H", 5_000_000, ""),
    ("Foto & video", "", "Foto pra-nikah", 2_000_000, ""),
    ("Hantaran & mas kawin", "", "Mas kawin", 3_000_000, ""),
    ("Hantaran & mas kawin", "", "Cincin kawin", 3_500_000, ""),
    ("Hantaran & mas kawin", "Hantaran", "Set perawatan", 750_000, ""),
    ("Hantaran & mas kawin", "Hantaran", "Sepatu & tas", 1_000_000, ""),
    ("Hantaran & mas kawin", "Hantaran", "Kain & busana", 1_250_000, ""),
    ("Hantaran & mas kawin", "Hantaran", "Kotak hantaran", 500_000, ""),
    ("Undangan & suvenir", "", "Undangan cetak", 1_500_000, "contoh: 300 lembar"),
    ("Undangan & suvenir", "", "Undangan digital", 250_000, ""),
    ("Undangan & suvenir", "", "Suvenir", 1_750_000, ""),
    ("Cadangan", "", "Dana tak terduga", 5_000_000, "sekitar 5-10% dari total"),
]
# agenda: (judul, hari sebelum Hari-H)
_WEDDING_AG = [
    ("Sepakati anggaran & tanggal", 240), ("Survei & booking gedung", 180), ("Pilih katering & tes rasa", 150),
    ("Booking foto & video", 120), ("Daftar pencatatan nikah", 90), ("Pesan busana", 90),
    ("Sebar undangan", 45), ("Fitting busana", 30), ("Konfirmasi semua vendor", 7), ("Gladi bersih", 1),
]
_HOUSE = [
    ("Perizinan & desain", "", "Gambar arsitek", 6_000_000, ""),
    ("Perizinan & desain", "", "Izin bangunan", 4_000_000, ""),
    ("Perizinan & desain", "", "Uji tanah", 2_000_000, ""),
    ("Pondasi & struktur", "", "Galian & pondasi", 35_000_000, ""),
    ("Pondasi & struktur", "", "Sloof, kolom & balok", 45_000_000, ""),
    ("Pondasi & struktur", "", "Pengecoran dak", 40_000_000, ""),
    ("Dinding & atap", "", "Bata & plester", 40_000_000, ""),
    ("Dinding & atap", "", "Rangka atap", 25_000_000, ""),
    ("Dinding & atap", "", "Genteng", 25_000_000, ""),
    ("Listrik & air", "", "Instalasi listrik", 15_000_000, ""),
    ("Listrik & air", "", "Pipa & sumber air", 12_000_000, ""),
    ("Listrik & air", "", "Kloset, wastafel & keran", 8_000_000, ""),
    ("Finishing", "", "Lantai keramik", 25_000_000, ""),
    ("Finishing", "", "Cat", 10_000_000, ""),
    ("Finishing", "", "Pintu & jendela", 20_000_000, ""),
    ("Finishing", "", "Plafon", 5_000_000, ""),
    ("Upah tukang", "", "Borongan tenaga kerja", 80_000_000, "contoh: tenaga saja, bahan terpisah"),
    ("Cadangan", "", "Biaya tak terduga", 40_000_000, "sekitar 10% dari total"),
]
_HOUSE_AG = [
    ("Gambar desain selesai", 300), ("Izin bangunan keluar", 240), ("Mulai pondasi", 210),
    ("Struktur & dak selesai", 150), ("Atap terpasang", 100), ("Listrik & air terpasang", 60),
    ("Finishing selesai", 14), ("Serah terima / pindahan", 0),
]
_EDU = [
    ("TK", "", "Uang pangkal TK", 5_000_000, "hapus jenjang yang tidak perlu"),
    ("TK", "", "SPP 2 tahun", 9_600_000, "contoh: Rp 400.000/bulan"),
    ("TK", "", "Seragam & buku TK", 1_500_000, ""),
    ("SD", "", "Uang pangkal SD", 15_000_000, ""),
    ("SD", "", "SPP tahun pertama SD", 12_000_000, ""),
    ("SD", "", "Seragam & buku SD", 2_500_000, ""),
    ("SMP", "", "Uang pangkal SMP", 20_000_000, ""),
    ("SMP", "", "SPP tahun pertama SMP", 15_000_000, ""),
    ("SMP", "", "Seragam & buku SMP", 3_000_000, ""),
    ("SMA", "", "Uang pangkal SMA", 25_000_000, ""),
    ("SMA", "", "SPP tahun pertama SMA", 18_000_000, ""),
    ("SMA", "", "Seragam & buku SMA", 3_500_000, ""),
    ("Kuliah", "", "Uang pangkal kuliah", 40_000_000, ""),
    ("Kuliah", "", "Biaya semester pertama", 10_000_000, ""),
    ("Kuliah", "", "Laptop & perlengkapan", 10_000_000, ""),
]

vTEMPLATES = {
    "BLANK": {"Rows": [], "Agenda": []},
    "WEDDING": {"Rows": _WEDDING, "Agenda": _WEDDING_AG},
    "HOUSE": {"Rows": _HOUSE, "Agenda": _HOUSE_AG},
    "EDUCATION": {"Rows": _EDU, "Agenda": []},
}
vFILE = {"BLANK": "template-kosong", "WEDDING": "contoh-biaya-pernikahan", "HOUSE": "contoh-membangun-rumah",
         "EDUCATION": "contoh-pendidikan-anak"}

_HELP = [
    ("Pos", "Kelompok besar biaya, misalnya Konsumsi tamu. Wajib."),
    ("Kelompok", "Opsional: wadah beberapa item sejenis di dalam pos, misalnya Hantaran."),
    ("Item", "Nama barang / biaya. Kosong = baris ini anggaran pos-nya sendiri."),
    ("Jenis", "Label bebas, opsional."),
    ("Anggaran", "Nominal rencana, angka saja tanpa Rp (contoh 2500000). Wajib untuk item."),
    ("Estimasi", "Harga yang kamu temukan, opsional."),
    ("Harga deal", "Harga beli / deal, isi kalau sudah pasti."),
    ("Ditanggung", "Kosong = ikut goal. Atau 70 / 70/30 / nama orang."),
    ("Status", "Rencana / Selesai / Batal. Kosong = Rencana."),
    ("Link", "Tautan toko / vendor, opsional."),
    ("Catatan", "Bebas."),
    ("", ""),
    ("Agenda", "Sheet Persiapan: nama kegiatan. Wajib."),
    ("Target tanggal", "Format 2027-01-15 atau 15/01/2027."),
    ("Status (Persiapan)", "Belum / Selesai."),
    ("PIC", "Nama, dua nama, atau Berdua."),
]


def list_templates() -> list[dict]:
    return [{"Code": k, "Items": len(v["Rows"]), "Pos": len({r[0] for r in v["Rows"]}), "Agenda": len(v["Agenda"])}
            for k, v in vTEMPLATES.items()]


def _event(pGoal: dict) -> date:
    """Hari-H goal disimpan sebagai teks ISO (YYYY-MM-DD); belum diisi -> 12 bulan dari hari ini."""
    v = pGoal.get("VEVENTDT")
    if not v:
        return today_wib() + timedelta(days=365)
    return date.fromisoformat(v[:10]) if isinstance(v, str) else wib_date(v)


def build(pCode: str, pGoal: dict) -> tuple[bytes, str]:
    import xlsxwriter  # noqa: PLC0415

    vT = vTEMPLATES.get(str(pCode or "").upper())
    if vT is None:
        from services.transaction.txn_common import TxnError  # noqa: PLC0415
        raise TxnError(404, "Template not found")
    dEv = _event(pGoal)
    bio = io.BytesIO()
    wb = xlsxwriter.Workbook(bio, {"in_memory": True, "strings_to_formulas": False})
    fH = wb.add_format({"bold": True, "bg_color": "#E7F3EE", "font_color": "#065F46", "border": 1,
                        "border_color": "#CBD5E1", "font_name": "Arial"})
    fT = wb.add_format({"font_name": "Arial"})
    fM = wb.add_format({"num_format": "#,##0", "font_name": "Arial"})
    fB = wb.add_format({"bold": True, "font_name": "Arial", "font_size": 12})
    fW = wb.add_format({"font_name": "Arial", "font_color": "#92400E", "text_wrap": True})

    ws = wb.add_worksheet("Anggaran")
    for i, s in enumerate(aBUDGET_COLS):
        ws.write(0, i, s, fH)
    for r, (sPos, sGrp, sItem, nAmt, sNote) in enumerate(vT["Rows"], start=1):
        ws.write(r, 0, sPos, fT)
        ws.write(r, 1, sGrp, fT)
        ws.write(r, 2, sItem, fT)
        ws.write_number(r, 4, nAmt, fM)
        ws.write(r, 8, "Rencana", fT)
        ws.write(r, 10, sNote, fT)
    for i, n in enumerate([22, 18, 28, 12, 14, 14, 14, 12, 10, 24, 32]):
        ws.set_column(i, i, n)
    ws.freeze_panes(1, 0)

    wa = wb.add_worksheet("Persiapan")
    for i, s in enumerate(aAGENDA_COLS):
        wa.write(0, i, s, fH)
    for r, (sTitle, nDays) in enumerate(vT["Agenda"], start=1):
        wa.write(r, 0, sTitle, fT)
        wa.write(r, 2, (dEv - timedelta(days=nDays)).isoformat(), fT)
        wa.write(r, 4, "Belum", fT)
    for i, n in enumerate([30, 12, 16, 16, 10, 12, 20, 30]):
        wa.set_column(i, i, n)
    wa.freeze_panes(1, 0)

    wp = wb.add_worksheet("Petunjuk")
    wp.write(0, 0, "Cara memakai template myfinaa", fB)
    if vT["Rows"]:
        wp.write(1, 0, "Semua angka di file ini angka CONTOH (data karangan, dibulatkan), bukan harga di kotamu. "
                       "Ubah sesuai kebutuhan sebelum diimpor.", fW)
    else:
        wp.write(1, 0, "Template kosong: isi sheet Anggaran dan (kalau perlu) Persiapan, lalu impor.", fW)
    wp.write(2, 0, "Impor di myfinaa: Savings Goals › buka goal › tab Anggaran (atau Persiapan) › Import Excel. "
                   "Sheet Persiapan bisa diimpor setelah Hari-H goal diisi.", fT)
    wp.write(4, 0, "Kolom", fH)
    wp.write(4, 1, "Cara mengisi", fH)
    for r, (a, b) in enumerate(_HELP, start=5):
        wp.write(r, 0, a, fT)
        wp.write(r, 1, b, fT)
    nEx = 6 + len(_HELP)
    wp.write(nEx, 0, "Contoh 1 baris (jangan disalin ke sini; sheet ini tidak ikut diimpor):", fB)
    for i, s in enumerate(aBUDGET_COLS):
        wp.write(nEx + 1, i, s, fH)
    for i, v in enumerate(["Konsumsi tamu", "", "Prasmanan", "", 20000000, 18500000, "", "", "Rencana", "", "400 porsi"]):
        (wp.write_number if isinstance(v, int) else wp.write)(nEx + 2, i, v, fM if isinstance(v, int) else fT)
    wp.set_column(0, 0, 26)
    wp.set_column(1, 1, 70)
    wb.close()
    return bio.getvalue(), f"myfinaa-{vFILE[str(pCode).upper()]}.xlsx"


def as_b64(pCode: str, pGoal: dict) -> str:
    return base64.b64encode(build(pCode, pGoal)[0]).decode()
