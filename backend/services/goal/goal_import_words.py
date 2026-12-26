# =========================
# TEBAKAN KOLOM IMPORT: nama kolom di file pengguna -> field myfinaa
# Dipakai backend (mencari baris judul) dan dicerminkan di frontend (importWords.js) untuk tebakan awal.
# =========================
import re

# urutan penting: pola yang lebih spesifik dulu
aRULES = [
    ("ignore", r"^(no\.?|nomor|#|selisih.*|sisa.*|total harga.*|jumlah item|progres.*|status bayar|dibayar|sudah dibayar|realisasi.*total)$"),
    ("item", r"sub.?item"),
    ("deal", r"(harga.*(beli|aktual|deal|final)|aktual|realisasi|actual|deal price|harga deal)"),
    ("estimate", r"(estimasi|estimate|perkiraan|rincian harga|harga (toko|online|marketplace)|harga satuan|^harga$)"),
    ("budget", r"(anggaran|budget|rencana|plafon|alokasi)"),
    ("split", r"(ditanggung|tanggungan|bagian|share|split|%)"),
    ("status", r"(status|sudah dibeli|dibeli|done|selesai|lunas)"),
    ("link", r"(link|url|tautan|marketplace|toko)"),
    ("note", r"(catatan|keterangan|note|ket\.?|deskripsi|rincian paket)"),
    ("jenis", r"^(jenis|tipe|type|kategori barang)$"),
    ("item", r"(sub.?item|item|barang|nama barang|rincian|produk|detail)"),
    ("group", r"(kelompok|grup|group|kategori|category)"),
    ("pos", r"(^pos\b|pos pengeluaran|pos biaya|komponen|bagian acara)"),
]


def guess_field(pHeader: str) -> str | None:
    s = " ".join(str(pHeader or "").lower().split())
    if not s:
        return None
    for sField, sPat in aRULES:
        if re.search(sPat, s):
            return sField
    return None
