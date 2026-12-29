# =========================
# MODE DEMO (APP_DEMO=true, database DEMO*)
# - unduhan (template Excel, export Excel, arsip ZIP) ditolak di server, bukan hanya disembunyikan di layar
# - keamanan akun (password, PIN, perangkat tepercaya, sidik jari, lupa password, profil) tidak bisa diubah:
#   akun demo dipakai bersama banyak pengunjung
# - login: tanpa kunci akibat salah password, tanpa batas 3 perangkat, tanpa notifikasi login
# Template tetap bisa DIPAKAI di dalam aplikasi (isi dibaca server langsung), hanya filenya yang tidak bisa diambil.
# =========================
import re

from core.response import res
from core.settings import get_settings

nDEMO_SESSIONS = 500  # sesi aktif per akun demo (biasanya 3)


def is_demo() -> bool:
    return bool(get_settings().APP_DEMO)


def blocked():
    """None bila boleh; respons 403 bila sedang mode demo."""
    return res(0, "Downloads are turned off in the demo", None, 403) if is_demo() else None


def locked():
    """None bila boleh; respons 403 untuk pengaturan akun yang dikunci di demo."""
    return res(0, "Not available in the demo: demo accounts are shared", None, 403) if is_demo() else None


def accounts() -> list[dict]:
    """Akun demo untuk ditampilkan di halaman login (kosong bila bukan demo)."""
    if not is_demo():
        return []
    from services.demo.demo_data import aUSERS, sPASSWORD  # noqa: PLC0415
    return [{"Username": u, "Name": n, "Password": sPASSWORD} for _, u, n, _ in aUSERS]


# (metode, pola path) yang ditolak di demo; dicek di middleware app.py sebelum router
aLOCKED = [(m, re.compile(p)) for m, p in [
    ("POST", (r"^/api/auth/(pin-login|pin|pin/remove|trust-this-device|devices/revoke-all|logout-all|"
              r"change-password|forgot|verify-otp|reset-password)$")),
    ("POST", r"^/api/auth/passkey/"),
    ("PUT", r"^/api/auth/profile$"),
    ("DELETE", r"^/api/auth/devices/"),
    ("POST", r"^/api/users/\d+/reset-password$"),
    ("PUT", r"^/api/settings/(global|go-live)$"),
    ("POST", r"^/api/settings/storage/cleanup$"),
    ("PUT", r"^/api/setup/history$"),
]]


def demo_locked_path(sMethod: str, sPath: str) -> bool:
    return is_demo() and any(sMethod == m and p.search(sPath) for m, p in aLOCKED)
