# =========================
# PESAN DUA BAHASA (EN bawaan, ID)
# - Service menulis pesan dalam bahasa Inggris; teks Inggris itu sekaligus kunci katalog (seperti gettext).
# - Bahasa diambil dari header X-MYF-Lang (dikirim frontend), lalu res() menerjemahkan Message-nya.
# - {0}, {1}, ... = nilai yang diisi di dalam pesan (nama dompet, nominal, tanggal).
# - Pesan yang belum ada di katalog tetap tampil dalam bahasa Inggris.
# =========================
import re
from functools import lru_cache
from contextvars import ContextVar
from core.i18n_id import _vFIELD, vID  # katalog EN -> ID (data, dipisah dari kode)

vLangCtx: ContextVar[str] = ContextVar("vLangCtx", default="EN")
aLANGS = ("EN", "ID")


def norm_lang(pLang: str | None) -> str:
    sLang = (pLang or "").upper()[:2]
    return sLang if sLang in aLANGS else "EN"




# Pesan bertemplate -> pola regex: "{0} only has {1} free" cocok dengan "BCA only has Rp 5.000 free"
_aPATTERNS = []
for _sEn, _sId in vID.items():
    if re.search(r"\{\d+\}", _sEn):
        _aParts = re.split(r"(\{\d+\})", _sEn)
        _sRx = "".join("(?P<p%s>.+?)" % p[1:-1] if re.fullmatch(r"\{\d+\}", p) else re.escape(p.replace("{{", "{").replace("}}", "}")) for p in _aParts)
        _aPATTERNS.append((len(re.sub(r"\{\d+\}", "", _sEn)), re.compile("^" + _sRx + "$", re.S), _sId))
_aPATTERNS.sort(key=lambda x: -x[0])  # pola paling spesifik (teks tetap terpanjang) dicoba lebih dulu


# Kolom yang diisi pengguna sendiri: tidak pernah diterjemahkan
_sKEEP = {"Name", "DisplayName", "Username", "EmailPrimary", "EmailSecondary", "Email", "Category", "Categories", "Provider",
          "ToWallet", "FromWallet", "Partner", "PartnerName", "Creator", "Phrase", "VoidReason",
          "AdjReason", "Code", "Database", "By"}


# Nama bulan Inggris di label periode/tanggal dari server ("May 2027", "05 Dec 2026") -> ID ("Mei 2027", "05 Des 2026")
_vMON_ID = {"May": "Mei", "Aug": "Agu", "Oct": "Okt", "Dec": "Des"}
_reMON = re.compile(r"\b(May|Aug|Oct|Dec)(?= \d{4}\b|\d{2}\b)")


def id_months(s: str) -> str:
    return _reMON.sub(lambda m: _vMON_ID[m.group(1)], s)


# Teks bebas tulisan pengguna: boleh diterjemahkan bila persis teks sistem, tapi nama bulannya tidak diubah
_sFREE = {"Note", "Notes", "Memo", "Description", "Desc", "Reason", "Title", "Text", "Item", "Items"}


def tr_data(pData, pLang: str | None = None):
    """Terjemahkan teks sistem di dalam Data (rekursif). Teks yang tidak ada di katalog tetap apa adanya."""
    sLang = pLang or vLangCtx.get()
    if sLang == "EN":
        return pData
    return _walk(pData, sLang)


def _walk(v, sLang):
    if isinstance(v, dict):
        return {k: (x if k in _sKEEP else _tr_free(x, sLang) if (k in _sFREE and isinstance(x, str)) else _walk(x, sLang)) for k, x in v.items()}
    if isinstance(v, list):
        return [_walk(x, sLang) for x in v]
    if isinstance(v, str) and len(v) < 600 and (" " in v or v in vID):
        return id_months(_tr_cached(v, sLang)) if sLang == "ID" else _tr_cached(v, sLang)
    return v


def _tr_free(s: str, sLang: str) -> str:
    """Teks bebas: diterjemahkan hanya bila cocok katalog; kalau tidak, dibiarkan persis (nama bulan juga)."""
    sOut = _tr_cached(s, sLang)
    return s if sOut == id_months(s) else sOut


@lru_cache(maxsize=4096)
def _tr_cached(s: str, sLang: str) -> str:
    return tr(s, sLang)


def tr(pMessage: str, pLang: str | None = None) -> str:
    """Terjemahkan pesan ke bahasa permintaan ini (atau pLang)."""
    sLang = pLang or vLangCtx.get()
    if sLang == "EN" or not pMessage or not isinstance(pMessage, str):
        return pMessage
    sHit = vID.get(pMessage)
    if sHit is not None:
        return id_months(sHit.replace("{{", "{").replace("}}", "}"))
    for _n, vRx, sId in _aPATTERNS:
        m = vRx.match(pMessage)
        if m:
            return id_months(re.sub(r"\{(\d+)\}", lambda x: _vFIELD.get(m.group("p" + x.group(1)), m.group("p" + x.group(1))), sId))
    return id_months(pMessage) if sLang == "ID" else pMessage
