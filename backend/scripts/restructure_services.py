# =========================
# PINDAHKAN FILE backend/services KE SUBFOLDER PER MODUL (sekali jalan)
#   services/wallet_service.py  ->  services/wallet/wallet_service.py, dst.
#   Semua import di backend (app.py, routers, services, scripts) ikut diperbarui otomatis.
#
# Pengaman:
#   1. Hanya jalan bila git bersih (semua perubahan sudah di-commit) -> mudah dibatalkan
#   2. Berhenti tanpa mengubah apa pun bila ada file services yang tidak dikenal / kurang
#   3. Setelah pindah: semua file dicek bisa di-compile & setiap modul bisa di-import
# Batalkan (bila perlu):  git reset --hard HEAD   (aman, karena sebelum jalan semua sudah di-commit)
#
# Jalankan dari folder backend:  python -m scripts.restructure_services
# =========================
import importlib
import os
import py_compile
import re
import shutil
import subprocess
import sys
from pathlib import Path

vGROUPS = {
    "advisor": ["advisor_service", "advisor_whatif"],
    "auth": ["auth_service"],
    "budget": ["budget_service", "budget_view", "plan_metrics"],
    "closing": ["closing_recon", "closing_service", "closing_snapshot"],
    "goal": ["goal_move", "goal_service", "goal_trx"],
    "installment": ["installment_bill", "installment_common", "installment_contract", "installment_service",
                    "installment_view"],
    "overview": ["overview_analysis", "overview_service"],
    "period": ["period_admin", "period_core", "period_service"],
    "recurring": ["recurring_item", "recurring_service", "recurring_template"],
    "settings": ["settings_service", "setup_service"],
    "split": ["split_partner", "split_remind", "split_service"],
    "transaction": ["transaction_service", "transfer_service", "txn_common"],
    "wallet": ["wallet_service", "wallet_source"],
}
vDESC = {
    "advisor": "PayLater Advisor & What-if", "auth": "Login, OTP, password",
    "budget": "Budgets, Expense Cap, angka periode",
    "closing": "Period Closing", "goal": "Savings Goals", "installment": "Installments & Bills",
    "overview": "Overview & grafik", "period": "Periode (buat, geser, kunci)", "recurring": "Transaksi berulang",
    "settings": "Settings & Initial Setup", "split": "Split Bill", "transaction": "Income & Expense, Transfers",
    "wallet": "Dompet & saldo",
}
vMOD = {m: g for g, aMods in vGROUPS.items() for m in aMods}
pBACKEND = Path(__file__).resolve().parent.parent
pSERVICES = pBACKEND / "services"
aSKIP_DIRS = {".venv", "venv", "__pycache__", ".git", ".ruff_cache", "node_modules"}


def _git(*aArgs) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *aArgs], cwd=pBACKEND, capture_output=True, text=True)


def _py_files() -> list[Path]:
    aOut = []
    for sRoot, aDirs, aFiles in os.walk(pBACKEND):
        aDirs[:] = [d for d in aDirs if d not in aSKIP_DIRS]
        aOut += [Path(sRoot) / f for f in aFiles if f.endswith(".py")]
    return aOut


def _swap(sFmt: str):
    """Ganti nama modul lama -> services.<folder>.<modul>; nama yang bukan modul services dibiarkan."""
    return lambda m: sFmt.format(g=vMOD[m.group(1)], m=m.group(1)) if m.group(1) in vMOD else m.group(0)


def _rewrite(sText: str) -> str:
    sText = re.sub(r"\bfrom services import (\w+)", _swap("from services.{g} import {m}"), sText)
    sText = re.sub(r"\bfrom services\.(\w+) import", _swap("from services.{g}.{m} import"), sText)
    sText = re.sub(r"\bimport services\.(\w+)", _swap("import services.{g}.{m}"), sText)
    return sText


def main() -> int:
    print(f"=== Pindahkan services ke subfolder ({pSERVICES}) ===")
    aHave = sorted(p.stem for p in pSERVICES.glob("*.py") if p.stem != "__init__")
    if not aHave and all((pSERVICES / g).is_dir() for g in vGROUPS):
        print("Sudah dipindahkan sebelumnya. Tidak ada yang dikerjakan.")
        return 0
    aUnknown = [m for m in aHave if m not in vMOD]
    aMissing = [m for m in vMOD if m not in aHave]
    if aUnknown or aMissing:
        print("BERHENTI, tidak ada yang diubah.")
        if aUnknown:
            print("  File tidak dikenal (beri tahu Claude):", ", ".join(aUnknown))
        if aMissing:
            print("  File yang seharusnya ada tetapi tidak ditemukan:", ", ".join(aMissing))
        return 1

    vGit = _git("status", "--porcelain")
    bGit = vGit.returncode == 0
    if bGit and vGit.stdout.strip():
        print("BERHENTI: masih ada perubahan yang belum di-commit. Commit dulu, lalu jalankan lagi:")
        print(vGit.stdout)
        return 1
    if not bGit:
        print("PERINGATAN: folder ini bukan repo git; pemindahan tidak bisa dibatalkan otomatis.")
        if input("Ketik YES untuk tetap lanjut: ").strip() != "YES":
            print("Dibatalkan.")
            return 1

    print(f"Akan memindahkan {len(aHave)} file ke {len(vGROUPS)} subfolder dan memperbarui import.")
    if input("Ketik YES untuk lanjut: ").strip() != "YES":
        print("Dibatalkan.")
        return 1

    # 1. Pindahkan file
    for sGroup, aMods in vGROUPS.items():
        pDir = pSERVICES / sGroup
        pDir.mkdir(exist_ok=True)
        (pDir / "__init__.py").write_text(f"# Paket services/{sGroup}: {vDESC[sGroup]}\n", encoding="utf-8")
        for sMod in aMods:
            pOld, pNew = pSERVICES / f"{sMod}.py", pDir / f"{sMod}.py"
            if bGit:
                vRes = _git("mv", str(pOld), str(pNew))
                if vRes.returncode != 0:
                    print("git mv gagal:", vRes.stderr, "\nBatalkan dengan: git reset --hard HEAD")
                    return 1
            else:
                shutil.move(str(pOld), str(pNew))
    shutil.rmtree(pSERVICES / "__pycache__", ignore_errors=True)

    # 2. Perbarui import di semua file Python backend (kecuali script ini)
    nChanged = 0
    for pFile in _py_files():
        if pFile.resolve() == Path(__file__).resolve():
            continue
        sOld = pFile.read_text(encoding="utf-8")
        sNew = _rewrite(sOld)
        if sNew != sOld:
            pFile.write_text(sNew, encoding="utf-8")
            nChanged += 1
    print(f"  Import diperbarui di {nChanged} file")

    # 3. Verifikasi: compile semua file & import setiap modul
    aErr = []
    for pFile in _py_files():
        try:
            py_compile.compile(str(pFile), doraise=True)
        except py_compile.PyCompileError as vErr:
            aErr.append(f"{pFile}: {vErr.msg}")
    sys.path.insert(0, str(pBACKEND))
    for sMod, sGroup in vMOD.items():
        try:
            importlib.import_module(f"services.{sGroup}.{sMod}")
        except Exception as vErr:  # noqa: BLE001 - tampilkan apa pun yang gagal
            aErr.append(f"services.{sGroup}.{sMod}: {type(vErr).__name__}: {vErr}")
    for sMod in ("app", "scripts.init_db", "scripts.reset_transactions", "scripts.reset_test_data",
                 "scripts.reset_prod_data"):
        try:
            importlib.import_module(sMod)
        except Exception as vErr:  # noqa: BLE001
            aErr.append(f"{sMod}: {type(vErr).__name__}: {vErr}")
    vOld = re.compile(r"\bservices\.(" + "|".join(vMOD) + r")\b")
    sLeft = [str(p) for p in _py_files()
             if p.resolve() != Path(__file__).resolve() and vOld.search(p.read_text(encoding="utf-8"))]
    aErr += [f"Import lama masih ada: {s}" for s in sLeft]

    if aErr:
        print("\nGAGAL VERIFIKASI:")
        for s in aErr:
            print("  -", s)
        print("\nBatalkan semua perubahan dengan:  git reset --hard HEAD   lalu kirim pesan error ini ke Claude.")
        return 1
    print("\nSelesai & terverifikasi: semua file bisa di-compile dan semua modul bisa di-import.")
    print("Langkah berikutnya: jalankan uvicorn, cek beberapa halaman, lalu commit:")
    print('  git add -A && git commit -m "Restructure backend services into module folders"')
    return 0


if __name__ == "__main__":
    sys.exit(main())
