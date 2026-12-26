# =========================
# TEBAKAN KOLOM IMPORT PERSIAPAN (cermin: frontend/src/features/goals/agenda/agendaWords.js)
# Urutan penting: pola yang lebih spesifik dulu.
# =========================
import re

aRULES = [
    ("ignore", r"^(no\.?|nomor|#)$|^h[-+ ]|hari ke acara|^(bulan|fase|bulan / fase|bulan/fase)$|^diundur$"),
    ("done", r"(tanggal|tgl)\s*selesai|selesai\s*(tanggal|tgl|pada)|done date|completed"),
    ("start", r"(tanggal|tgl)\s*mulai|^mulai|start"),
    ("pic", r"\bpic\b|penanggung|\boleh\b|\bsiapa\b|\bwho\b|\bowner\b"),
    ("status", r"status|selesai|sudah|done"),
    ("item", r"item|pos|anggaran"),
    ("note", r"catatan|keterangan|note|ket\.?$"),
    ("target", r"target|tanggal|tgl|deadline|due|jatuh tempo|date"),
    ("title", r"agenda|kegiatan|tugas|task|aktivitas|persiapan|judul|nama"),
]


def guess_field(pHeader: str) -> str | None:
    s = " ".join(str(pHeader or "").lower().split())
    if not s:
        return None
    for sField, sPat in aRULES:
        if re.search(sPat, s):
            return sField
    return None
