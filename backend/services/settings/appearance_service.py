# =========================
# TAMPILAN PER PENGGUNA: tema (light / dark) + warna aksen
# - Disimpan di konfigurasi user (MYFFAFIN_MSTCONFIGS: VTHEME, VACCENT, VLANG), jadi ikut ke semua perangkat.
# - VNOTEMODE: cara menampilkan penjelasan rumus & catatan: ICON (ikon ⓘ, bawaan) | FULL (teks lengkap) | HIDE.
#   Peringatan dan data selalu tampil; hanya penjelasan yang ikut pilihan ini.
# - VLANG: bahasa tampilan (EN bawaan / ID); pesan dari server ikut bahasa ini lewat header X-MYF-Lang.
# - Warna aksen dipakai untuk tombol (tulisan putih) dan tautan (di atas latar putih), sehingga kontrasnya
#   terhadap putih wajib >= 4.5 : 1 (WCAG AA). Warna status (merah/kuning/hijau) tidak bisa diubah.
# =========================
import re

from core.audit import write_audit
from core.timeutil import now_utc
from services.settings.settings_service import SettingsError, _user_config, sCOL

sDEFAULT_THEME = "light"
sDEFAULT_ACCENT = "#047857"
sDEFAULT_LANG = "EN"
sDEFAULT_NOTES = "ICON"
aNOTE_MODES = ("ICON", "FULL", "HIDE")
aLANGS = ("EN", "ID")
nMIN_CONTRAST = 4.5
aPRESETS = [
    {"Name": "Emerald", "Hex": "#047857"},
    {"Name": "Blue", "Hex": "#2563eb"},
    {"Name": "Indigo", "Hex": "#4338ca"},
    {"Name": "Violet", "Hex": "#7c3aed"},
    {"Name": "Pink", "Hex": "#be185d"},
    {"Name": "Rust", "Hex": "#b45309"},
    {"Name": "Gold", "Hex": "#a16207"},
    {"Name": "Olive", "Hex": "#4d7c0f"},
    {"Name": "Teal", "Hex": "#0e7490"},
    {"Name": "Slate", "Hex": "#475569"},
]
_rHEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def _lum(sHex: str) -> float:
    def ch(n: int) -> float:
        c = n / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (int(sHex[i:i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def contrast_with_white(sHex: str) -> float:
    return round(1.05 / (_lum(sHex) + 0.05), 2)


def get_appearance(pDb, pUserId: int) -> dict:
    vCfg = _user_config(pDb, pUserId)
    return {"Theme": vCfg.get("VTHEME") or sDEFAULT_THEME, "Accent": vCfg.get("VACCENT") or sDEFAULT_ACCENT,
            "Lang": vCfg.get("VLANG") if vCfg.get("VLANG") in aLANGS else sDEFAULT_LANG,
            "Notes": vCfg.get("VNOTEMODE") if vCfg.get("VNOTEMODE") in aNOTE_MODES else sDEFAULT_NOTES,
            "Presets": aPRESETS, "MinContrast": nMIN_CONTRAST}


def update_notes_mode(pDb, pUser: dict, pMode: str) -> dict:
    sMode = str(pMode or "").upper()
    if sMode not in aNOTE_MODES:
        raise SettingsError(422, "Explanation mode must be ICON, FULL or HIDE")
    vOld = _user_config(pDb, pUser["IUSERID"])
    if vOld.get("VNOTEMODE") != sMode:
        pDb[sCOL].update_one({"IUSERID": pUser["IUSERID"]}, {"$set": {"VNOTEMODE": sMode, "DUPDATED": now_utc()}})
        write_audit(pDb, pUser["IUSERID"], "SETTINGS_NOTES", "CONFIG", pUser["IUSERID"],
                    {"VNOTEMODE": [vOld.get("VNOTEMODE"), sMode]})
    return get_appearance(pDb, pUser["IUSERID"])


def update_appearance(pDb, pUser: dict, pTheme: str, pAccent: str, pLang: str | None = None) -> dict:
    sTheme = str(pTheme or "").lower()
    if sTheme not in ("light", "dark"):
        raise SettingsError(422, "Theme must be light or dark")
    sAccent = str(pAccent or "").strip().lower()
    if not _rHEX.match(sAccent):
        raise SettingsError(422, "Accent colour must look like #047857")
    nRatio = contrast_with_white(sAccent)
    if nRatio < nMIN_CONTRAST:
        raise SettingsError(422, f"White text on this colour is hard to read (contrast {nRatio} : 1, minimum "
                                 f"{nMIN_CONTRAST} : 1). Choose a darker colour.")
    vOld = _user_config(pDb, pUser["IUSERID"])
    sLang = str(pLang or vOld.get("VLANG") or sDEFAULT_LANG).upper()
    if sLang not in aLANGS:
        raise SettingsError(422, "Language must be EN or ID")
    vNew = {"VTHEME": sTheme, "VACCENT": sAccent, "VLANG": sLang}
    vDiff = {k: [vOld.get(k), v] for k, v in vNew.items() if vOld.get(k) != v}
    if vDiff:
        pDb[sCOL].update_one({"IUSERID": pUser["IUSERID"]}, {"$set": dict(vNew, DUPDATED=now_utc())})
        write_audit(pDb, pUser["IUSERID"], "SETTINGS_APPEARANCE", "CONFIG", pUser["IUSERID"], vDiff)
    return get_appearance(pDb, pUser["IUSERID"])
