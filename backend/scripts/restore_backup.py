# =========================
# PULIHKAN BACKUP (hasil GitHub Actions repo my-finance-backup) ke database di .env
# - Sumber: folder hasil ekstrak, atau file .zip artifact yang diunduh dari GitHub (zip di dalam zip juga bisa)
# - Isi setiap collection MYFFAFIN_* di database tujuan DIHAPUS lalu diganti isi backup (index tetap)
# - Pengaman: menampilkan nama database tujuan; DVMYFIN cukup ketik YES; DBMYFIN harus ketik nama database
#   lalu YES. Uji pemulihan (BRD 9.4) dilakukan ke DVMYFIN.
# Catatan: setelah dipulihkan dari backup production, login memakai password production.
# Jalankan dari folder backend:  python -m scripts.restore_backup "D:\Downloads\myfinance-DBMYFIN-....zip"
# =========================
import io
import json
import sys
import zipfile
from pathlib import Path

from bson import json_util

from core.audit import write_audit
from core.database import get_db
from core.settings import get_settings

sPREFIX = "MYFFAFIN_"
nBATCH = 500


def _open_source(pPath: Path) -> dict:
    """{nama file: bytes} dari folder atau zip (termasuk zip di dalam zip)."""
    if pPath.is_dir():
        return {p.name: p.read_bytes() for p in pPath.iterdir() if p.is_file()}
    vFiles = {}

    def walk(pZip: zipfile.ZipFile):
        for sName in pZip.namelist():
            bData = pZip.read(sName)
            if sName.lower().endswith(".zip"):
                walk(zipfile.ZipFile(io.BytesIO(bData)))
            elif not sName.endswith("/"):
                vFiles[Path(sName).name] = bData

    walk(zipfile.ZipFile(pPath))
    return vFiles


def read_backup(pPath: Path) -> tuple[dict, dict]:
    vFiles = _open_source(pPath)
    if "manifest.json" not in vFiles:
        raise SystemExit("manifest.json not found: this is not a MY FINANCE backup.")
    vManifest = json.loads(vFiles["manifest.json"])
    vData = {}
    for sName in vManifest["Collections"]:
        bJsonl = vFiles.get(f"{sName}.jsonl")
        if bJsonl is None:
            raise SystemExit(f"{sName}.jsonl is missing from the backup.")
        vData[sName] = [json_util.loads(s) for s in bJsonl.decode("utf-8").splitlines() if s.strip()]
        if len(vData[sName]) != vManifest["Collections"][sName]:
            raise SystemExit(
                f"{sName}: expected {vManifest['Collections'][sName]} documents, found {len(vData[sName])}."
            )
    return vManifest, vData


def restore(pDb, pData: dict) -> dict:
    vOut = {}
    for sName, aDocs in pData.items():
        if not sName.startswith(sPREFIX):
            continue
        pDb[sName].delete_many({})
        for k in range(0, len(aDocs), nBATCH):
            pDb[sName].insert_many(aDocs[k : k + nBATCH], ordered=True)
        vOut[sName] = pDb[sName].count_documents({})
    return vOut


def main() -> int:
    if len(sys.argv) < 2:
        print('Usage: python -m scripts.restore_backup "<backup .zip or folder>"')
        return 1
    vManifest, vData = read_backup(Path(sys.argv[1]))
    sTarget = get_settings().MONGODB_DB
    print("=== PULIHKAN BACKUP ===")
    print(f"Backup  : {vManifest['Database']} · dibuat {vManifest['CreatedUtc']} (UTC)"
          f" · {vManifest['TotalDocuments']} dokumen")
    print(f"Tujuan  : {sTarget}   <-- CEK NAMA DATABASE INI")
    print("Semua data MYFFAFIN_* di database tujuan akan DIGANTI isi backup.")
    if sTarget == "DBMYFIN":
        print("\nPERINGATAN: tujuan adalah database PRODUKSI.")
        if input("Ketik nama database (DBMYFIN): ").strip() != "DBMYFIN":
            print("Dibatalkan.")
            return 1
    if input("Ketik YES untuk memulihkan: ").strip() != "YES":
        print("Dibatalkan.")
        return 1
    vDb = get_db()
    vCounts = restore(vDb, vData)
    aBad = [s for s, n in vCounts.items() if n != vManifest["Collections"][s]]
    for sName, n in vCounts.items():
        print(f"  {sName:28s} {n:6d}{'  <-- TIDAK SAMA' if sName in aBad else ''}")
    write_audit(
        vDb,
        None,
        "BACKUP_RESTORED",
        "DATABASE",
        None,
        {"From": vManifest["Database"], "Created": vManifest["CreatedUtc"], "Documents": sum(vCounts.values())},
    )
    if aBad:
        print("Selesai dengan selisih jumlah dokumen. Kirim pesan ini ke Claude.")
        return 1
    print(
        "Selesai: jumlah dokumen sama dengan backup. Jalankan python -m scripts.init_db untuk memastikan index lengkap."
    )
    if sTarget == "DBMYFIN":
        print("JANGAN LUPA: kembalikan .env ke MONGODB_DB=DVMYFIN")
    return 0


if __name__ == "__main__":
    sys.exit(main())
