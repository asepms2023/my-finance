# =========================
# CEK KECEPATAN KONEKSI KE MONGODB ATLAS (tidak mengubah data)
# Mengukur waktu bolak-balik 1 query sederhana sebanyak 20x dari laptop ini.
# Jalankan dari folder backend:  python -m scripts.db_latency
# =========================
import statistics
import time

from core.database import get_client, get_db
from core.settings import get_settings


def main() -> None:
    vCfg = get_settings()
    print(f"Database: {vCfg.MONGODB_DB}")
    t0 = time.perf_counter()
    get_client().admin.command("ping")
    print(f"Koneksi pertama (termasuk TLS & DNS): {(time.perf_counter() - t0) * 1000:.0f} ms")

    vDb = get_db()
    aMs = []
    for _ in range(20):
        t = time.perf_counter()
        vDb["MYFFAFIN_MSTCONFIGS"].find_one({"IUSERID": 0}, {"_id": 1})
        aMs.append((time.perf_counter() - t) * 1000)
    nMed = statistics.median(aMs)
    print(f"20 query: tercepat {min(aMs):.0f} ms · tengah {nMed:.0f} ms · terlambat {max(aMs):.0f} ms")
    vHello = get_client().admin.command("hello")
    print(f"Server Atlas: {vHello.get('me') or (vHello.get('hosts') or ['?'])[0]}")
    if nMed < 60:
        print("Koneksi normal. Overview (±57 query) seharusnya selesai sekitar", f"{nMed * 57 / 1000:.1f} detik.")
    elif nMed < 200:
        print("Agak lambat (jarak / internet). Overview ±", f"{nMed * 57 / 1000:.1f} detik.")
    else:
        print("SANGAT LAMBAT: masalah internet atau Atlas sedang dibatasi (cek Atlas → Metrics / Alerts).")


if __name__ == "__main__":
    main()
