# =========================
# JALANKAN BACAAN DATABASE SECARA PARALEL
# - Halaman berat (Overview, dll.) memanggil banyak query yang saling lepas; di Atlas tiap query ~15-30 ms.
#   Dijalankan bersamaan, waktu tunggu total = bagian terlama, bukan jumlah semuanya.
# - Hanya untuk BACAAN yang tidak saling bergantung. Hasil sama persis dengan cara berurutan.
# - Konteks permintaan (bahasa, dsb.) ikut dibawa ke tiap thread.
# - Otomatis berurutan di database tiruan (mongomock, tidak thread-safe) atau bila MYF_PARALLEL=0.
# =========================
import os
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context

# 4 thread: cukup memotong waktu tunggu; lebih banyak membuat Atlas M0 (batas operasi per detik) menahan query
_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="myf-par")


def _parallel_ok(pDb) -> bool:
    sMode = os.getenv("MYF_PARALLEL", "1")
    if sMode == "0":
        return False
    if sMode == "force":  # khusus uji: paksa paralel walau database tiruan
        return True
    return not type(getattr(pDb, "client", None)).__module__.startswith("mongomock")


def run_all(pDb, vJobs: dict) -> dict:
    """vJobs = {kunci: fungsi tanpa argumen} -> {kunci: hasil}. Error di satu fungsi diteruskan apa adanya."""
    if len(vJobs) < 2 or not _parallel_ok(pDb):
        return {k: f() for k, f in vJobs.items()}
    vFut = {k: _POOL.submit(copy_context().run, f) for k, f in vJobs.items()}
    return {k: v.result() for k, v in vFut.items()}
