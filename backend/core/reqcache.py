# =========================
# CACHE PER REQUEST (hanya untuk GET)
# Satu halaman memanggil konfigurasi global, periode berjalan, dan angka periode berkali-kali.
# Dengan MongoDB Atlas setiap query ±30-60 ms, jadi hasilnya disimpan sementara selama 1 request GET saja.
# Request yang mengubah data (POST/PUT/...) tidak memakai cache sehingga tidak pernah membaca data basi.
# =========================
from contextvars import ContextVar

_vCache: ContextVar[dict | None] = ContextVar("myf_req_cache", default=None)


def start():
    return _vCache.set({})


def stop(pToken) -> None:
    _vCache.reset(pToken)


def cached(pKey, fnLoad):
    vCache = _vCache.get()
    if vCache is None:
        return fnLoad()
    if pKey in vCache:
        return vCache[pKey]
    vValue = fnLoad()
    if vValue is not None:  # hasil kosong tidak disimpan (mis. periode yang baru akan dibuat)
        vCache[pKey] = vValue
    return vValue


def active() -> bool:
    """True bila sedang di dalam request GET (cache aktif)."""
    return _vCache.get() is not None


def clear() -> None:
    """Kosongkan cache request ini; dipanggil setelah sebuah GET menulis data (lock periode, buat periode, snapshot)."""
    vCache = _vCache.get()
    if vCache is not None:
        vCache.clear()
