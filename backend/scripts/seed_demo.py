# =========================
# DATA DEMO UNTUK DVMYFIN (KHUSUS DEV) - simulasi hari demi hari sampai tanggal tertentu
#
# Tujuan: mengisi beberapa periode ke depan supaya laporan Budget vs Actual & sinking fund bisa dicoba
# tanpa menunggu berbulan-bulan. Data dibuat lewat service aplikasi (aturan sama dengan input dari layar),
# dan "hari ini" dimajukan seperti TEST_TODAY, sehingga job harian (buat periode, auto close, recurring) ikut jalan.
#
# Yang dibuat: lihat scripts/seed_demo_sim.py (Income & Expense, Recurring, Installments, Split Bill,
# Savings Goals / sinking fund, Budgets, cek saldo & Period Closing). Semua catatan berawalan [DEMO].
#
# Script ini TIDAK menghapus data. Untuk data yang seluruhnya hasil simulasi sejak go-live:
#   1) python -m scripts.reset_transactions   (user, dompet, kategori, pengaturan, go-live, ringkasan 3 periode tetap)
#   2) python -m scripts.seed_demo --from-golive --until 2027-03-01
# Menambah di atas data yang ada (mulai hari ini):
#   python -m scripts.seed_demo --until 2027-03-01
#   python -m scripts.seed_demo --restore backup/dvmyfin_before_demo_YYYYMMDD_HHMMSS.json.gz
# Sebelum menulis, SELURUH isi DVMYFIN di-backup ke backend/backup/ (folder ini tidak ikut ter-commit).
# Setelah selesai, isi TEST_TODAY=<tanggal --until> di .env lalu jalankan backend seperti biasa.
# =========================
import argparse
import gzip
import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from bson import json_util

from core.database import get_db
from core.settings import get_settings
from core.timeutil import today_wib, wib_date
from scripts.seed_demo_sim import Sim, next_day
from services.period import period_service as prd

sBACKUP_DIR = Path("backup")


def _set_today(dDay: date) -> None:
    get_settings().TEST_TODAY = dDay.isoformat()  # test_today() membaca nilai ini setiap dipanggil


def _guard() -> None:
    vCfg = get_settings()
    if vCfg.MONGODB_DB != "DVMYFIN" or vCfg.APP_ENV != "development":
        raise SystemExit(f"Ditolak: hanya untuk DVMYFIN + development (sekarang {vCfg.MONGODB_DB} / {vCfg.APP_ENV}).")
    if input("Ketik DVMYFIN untuk lanjut: ").strip() != "DVMYFIN":
        raise SystemExit("Dibatalkan.")


def _backup(pDb) -> Path:
    sBACKUP_DIR.mkdir(exist_ok=True)
    vPath = sBACKUP_DIR / f"dvmyfin_before_demo_{datetime.now(timezone.utc):%Y%m%d_%H%M%S}.json.gz"
    vAll = {c: list(pDb[c].find()) for c in pDb.list_collection_names()}
    with gzip.open(vPath, "wt", encoding="utf-8") as f:
        f.write(json_util.dumps(vAll, json_options=json_util.CANONICAL_JSON_OPTIONS))
    print(f"Backup: {vPath} ({sum(len(v) for v in vAll.values())} dokumen, {len(vAll)} collection)")
    return vPath


def _restore(pDb, sFile: str) -> None:
    with gzip.open(sFile, "rt", encoding="utf-8") as f:
        vAll = json_util.loads(f.read())
    for sCol in pDb.list_collection_names():
        pDb[sCol].delete_many({})
    for sCol, aDocs in vAll.items():
        if aDocs:
            pDb[sCol].insert_many(aDocs)
    print(f"Restore selesai: {sum(len(v) for v in vAll.values())} dokumen dari {sFile}")


def main() -> int:
    vArg = argparse.ArgumentParser(description="Data demo DVMYFIN (khusus dev)")
    vArg.add_argument("--until", help="simulasi sampai tanggal ini (YYYY-MM-DD), mis. 2027-03-01")
    vArg.add_argument("--from-golive", action="store_true",
                      help="mulai dari tanggal go-live (dipakai setelah reset_transactions), bukan dari hari ini")
    vArg.add_argument("--restore", help="kembalikan DVMYFIN dari file backup .json.gz")
    vArg.add_argument("--seed", type=int, default=42, help="angka acak (hasil sama jika diulang)")
    a = vArg.parse_args()
    _guard()
    vDb = get_db()
    if a.restore:
        _restore(vDb, a.restore)
        return 0
    if not a.until:
        raise SystemExit("Isi --until YYYY-MM-DD atau --restore FILE")
    dEnd = date.fromisoformat(a.until)
    vG = prd.get_global_config(vDb)
    if not vG.get("DGOLIVE") or wib_date(vG["DGOLIVE"]) > today_wib():
        raise SystemExit("Go-live DVMYFIN harus sudah diisi dan tidak setelah hari ini.")
    dStart = wib_date(vG["DGOLIVE"]) if a.from_golive else today_wib()
    if dEnd <= dStart:
        raise SystemExit(f"--until harus setelah {dStart}.")
    if a.from_golive:
        nOld = vDb["MYFFAFIN_TXNTRANS"].count_documents({"VSTATUS": "ACTIVE"})
        if nOld and input(f"Masih ada {nOld} transaksi. Data demo akan DITAMBAHKAN sejak go-live "
                          "(bisa dobel). Jalankan reset_transactions dulu. Tetap lanjut? (y/N): ").strip() != "y":
            raise SystemExit("Dibatalkan.")
    random.seed(a.seed)
    vSim = Sim(vDb)
    if not vSim.aUsers:
        raise SystemExit("Tidak ada user aktif.")
    _backup(vDb)

    print(f"Simulasi {dStart} s.d. {dEnd} untuk: {', '.join(u['VUSERNAME'] for u in vSim.aUsers)}")
    _set_today(dStart)
    vSim.daily_job()
    vSim.setup(dStart)
    sLastCode = None
    dDay = dStart
    while dDay <= dEnd:
        _set_today(dDay)
        vSim.daily_job()
        vP = prd.current_period(vDb)
        sCode = vP["VPERIODCD"]
        if sCode != sLastCode:
            if sLastCode:
                vSim.close(sLastCode)  # periode lalu ditutup manual (sudah dicek saldonya)
            vSim.plan(sCode)
            print(f"  periode {sCode} mulai {dDay}")
            sLastCode = sCode
        vSim.recurring_due(dDay)
        vSim.bills_due(dDay)
        vSim.splits(dDay)
        vSim.spend(dDay)
        vSim.events(dDay)
        vSim.goals(dDay, sCode)
        vSim.period_end(dDay, vP)
        dDay = next_day(dDay)

    print("\nSelesai:", ", ".join(f"{k} {v}" for k, v in sorted(vSim.vCount.items())))
    if vSim.aErrors:
        print(f"Dilewati ({len(vSim.aErrors)}), contoh:")
        for s in vSim.aErrors[:10]:
            print("  -", s)
    aP = [f"{p['VPERIODCD']}={p['VSTATUS']}" for p in vDb[prd.sCOL_PERIODS].find().sort("VPERIODCD", 1)
          if wib_date(p["DEND"]) >= dStart - timedelta(days=40)]
    print("Status periode:", ", ".join(aP))
    print(f"\nLangkah berikut: isi TEST_TODAY={dEnd} di .env, lalu jalankan backend & frontend seperti biasa.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
