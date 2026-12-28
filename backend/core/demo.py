# =========================
# MODE DEMO: unduhan (template Excel, export Excel, arsip ZIP) ditolak di server, bukan hanya disembunyikan di layar.
# Template tetap bisa DIPAKAI di dalam aplikasi (isi dibaca server langsung), hanya filenya yang tidak bisa diambil.
# =========================
from core.response import res
from core.settings import get_settings


def is_demo() -> bool:
    return bool(get_settings().APP_DEMO)


def blocked():
    """None bila boleh; respons 403 bila sedang mode demo."""
    return res(0, "Downloads are turned off in the demo", None, 403) if is_demo() else None
