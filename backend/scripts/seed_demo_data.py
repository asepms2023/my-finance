# =========================
# DATA SKENARIO DEMO (dipakai seed_demo_sim.py): gaji, belanja, cicilan, goal, kejadian khusus
# Hanya untuk database DVMYFIN (development)
# =========================
from datetime import date

sNOTE = "[DEMO]"
# nama kategori: (min, max, peluang per hari, dompet yang disukai)
vSPEND = {
    "Food & Dining": (25_000, 90_000, 0.85, "any"),
    "Groceries": (80_000, 350_000, 0.22, "main"),
    "Transportation": (15_000, 60_000, 0.6, "any"),
    "Shopping": (100_000, 450_000, 0.06, "main"),
    "Personal Care": (30_000, 150_000, 0.05, "any"),
    "Entertainment": (50_000, 200_000, 0.05, "any"),
    "Household": (40_000, 250_000, 0.06, "main"),
    "Health": (50_000, 300_000, 0.03, "main"),
    "Rokok": (30_000, 35_000, 0.5, "cash"),
}
vBUDGET_SHARE = {"Food & Dining": 0.32, "Groceries": 0.16, "Transportation": 0.12, "Bills & Utilities": 0.15,
                 "Shopping": 0.06, "Household": 0.04, "Rokok": 0.05}
vUSER_CFG = {1: {"Salary": 8_000_000, "PayDay": 27, "Expected": 7_500_000, "Partner": -2_000_000, "Scale": 0.7},
             2: {"Salary": 6_000_000, "PayDay": 25, "Expected": 5_500_000, "Partner": 2_000_000, "Scale": 0.5}}
nPARTNER_TRF = 2_000_000
# (slot, nama, jenis, cicilan, tenor, tgl jatuh tempo, mulai berapa bulan setelah bulan go-live/mulai)
aCONTRACTS = [(1, "Kredit Motor", "LOAN", 760_000, 12, 10, 1), (1, "Shopee PayLater", "PAYLATER", 215_000, 3, 5, 2),
              (2, "Kredivo", "PAYLATER", 300_000, 6, 15, 1)]
aSINKING = [("Sinking: PBB", 350_000, "2027-08"), ("Sinking: Pajak motor", 300_000, "2027-11"),
            ("Sinking: Service motor", 600_000, "2027-02")]
dSERVICE_PAID = date(2027, 2, 10)
# kategori yang ada di Prod (nama, tipe, tanda): Regular untuk income tetap, Fixed untuk pengeluaran tetap
aPROD_CATS = [("Salary", "INCOME", "regular"), ("THR", "INCOME", None), ("Allowance", "INCOME", None),
              ("Incentive", "INCOME", None), ("Transport", "INCOME", None), ("Rokok", "EXPENSE", None),
              ("Family", "EXPENSE", "fixed"), ("Subscriptions", "EXPENSE", "fixed"),
              ("Bills & Utilities", "EXPENSE", "fixed")]
# kejadian khusus: (tanggal, slot, jenis, kategori, nominal, one-off, catatan)
aEVENTS = [(date(2026, 12, 15), 1, "EXPENSE", "Transportation", 450_000, True, "Service motor besar"),
           (date(2026, 12, 30), 2, "INCOME", "Incentive", 1_500_000, False, "Insentif"),
           (date(2027, 1, 28), 1, "EXPENSE", "Shopping", 1_250_000, True, "HP baru"),
           (date(2027, 1, 27), 1, "INCOME", "Allowance", 1_000_000, False, "Allowance"),
           (date(2027, 2, 14), 2, "EXPENSE", "Shopping", 600_000, True, "Hadiah")]
nFAMILY = 800_000          # slot 1 kirim ke keluarga setiap gajian (Fixed)
dPARTNER_BACK = date(2027, 2, 10)   # slot 2 transfer balik ke slot 1 (partner dua arah)
vSKIP_PLAN = {(1, "2027-01"), (1, "2027-02")}   # plan tidak disimpan -> terbawa dari plan tersimpan terakhir
