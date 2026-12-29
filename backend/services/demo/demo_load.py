# =========================
# PASANG DATA DEMO ke database DEMO* (mengganti seluruh isinya)
# Penjaga berlapis: APP_DEMO harus true DAN nama database harus berawalan DEMO; selain itu ditolak.
# Dipanggil oleh POST /api/jobs/demo-reset (cron-job.org tiap hari 00.00 WIB) atau scripts/demo_reset.py.
# =========================
import contextlib
import io

from core.settings import get_settings


class DemoGuardError(Exception):
    pass


def _guard(pDb) -> None:
    if not get_settings().APP_DEMO or not str(pDb.name).startswith("DEMO"):
        raise DemoGuardError(f"Refused: demo reset only runs with APP_DEMO=true on a DEMO* database (now {pDb.name})")


def _clean(v):
    """Rapikan teks hasil simulasi: spasi sisa awalan catatan dihapus, catatan kosong jadi None."""
    if isinstance(v, dict):
        return {k: (None if k.startswith("VNOTE") and isinstance(x, str) and not x.strip() else _clean(x))
                for k, x in v.items()}
    if isinstance(v, list):
        return [_clean(x) for x in v]
    if isinstance(v, str):
        return v.strip()
    return v


def load(pDb, pData: dict[str, list]) -> dict:
    """Ganti isi database demo dengan pData. Index dibuat sekali saat database masih kosong."""
    _guard(pDb)
    import scripts.init_db as idb  # noqa: PLC0415
    if "MYFFAFIN_MSTUSERS" not in pDb.list_collection_names():  # pemasangan pertama: collection + index
        with contextlib.redirect_stdout(io.StringIO()):
            idb.setup_collections(pDb)
    vCount = {}
    aNames = sorted(set(pDb.list_collection_names()) | {k for k in pData if not k.startswith("_")})
    for sCol in aNames:
        if not sCol.startswith("MYFFAFIN_"):
            continue
        aDocs = [_clean(d) for d in pData.get(sCol, [])]
        pDb[sCol].delete_many({})
        if aDocs:
            pDb[sCol].insert_many(aDocs, ordered=False)
        vCount[sCol] = len(aDocs)
    return vCount


def reset(pDb) -> dict:
    """Buat data demo sampai hari ini lalu pasang. Mengembalikan ringkasan."""
    _guard(pDb)
    from services.demo.demo_build import build  # noqa: PLC0415
    vData = build()
    vMeta = vData.pop("_meta", [{}])[0]
    vCount = load(pDb, vData)
    return {"Built": vMeta.get("Built"), "Documents": sum(vCount.values()),
            "Skipped": len(vMeta.get("Errors") or []), "Collections": len(vCount)}
