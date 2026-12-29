# =========================
# RESET DATA DEMO dari laptop (sama dengan POST /api/jobs/demo-reset)
# Hanya jalan bila .env berisi APP_DEMO=true dan MONGODB_DB berawalan DEMO (mis. DEMOMYFIN).
# Jalankan dari folder backend:  python -m scripts.demo_reset
# =========================
import sys

from core.database import get_db
from services.demo import demo_load


def main() -> int:
    try:
        vOut = demo_load.reset(get_db())
    except demo_load.DemoGuardError as vErr:
        print(vErr)
        return 1
    print(f"Selesai: {vOut['Documents']} dokumen di {vOut['Collections']} collection (data s.d. {vOut['Built']}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
