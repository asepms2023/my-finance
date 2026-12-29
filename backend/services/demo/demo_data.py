# =========================
# SKENARIO DATA DEMO (pasangan dummy Bima & Sari) - semua tanggal relatif terhadap hari mulai simulasi
# Dipakai demo_build.py. Tidak ada nama, rekening, atau angka milik pengguna asli.
# =========================
from datetime import date, timedelta

sPASSWORD = "demo123"
# (slot, username, nama tampilan, email dummy)
aUSERS = [(1, "demo-pria", "Bima", "demo-pria@example.invalid"),
          (2, "demo-wanita", "Sari", "demo-wanita@example.invalid")]
# dompet per slot: (nama, tipe, saldo awal, tabungan?) ; kartu kredit: limit & tgl jatuh tempo
vWALLETS = {
    1: [("Rekening Utama", "CASHLESS", 6_500_000, False), ("E-Wallet", "CASHLESS", 450_000, False),
        ("Tunai", "CASH", 300_000, False), ("Tabungan Bersama", "CASHLESS", 4_000_000, True)],
    2: [("Rekening Gaji", "CASHLESS", 3_800_000, False), ("Dompet Digital", "CASHLESS", 250_000, False),
        ("Tunai", "CASH", 200_000, False), ("Tabungan Sari", "CASHLESS", 1_500_000, True)],
}
vCARD = {1: ("Kartu Kredit", 8_000_000, 17)}
nMONTHS = 5  # data 5 periode sampai hari ini

# belanja harian: kategori -> (min, max, peluang per hari, dompet yang disukai)
vSPEND = {
    "Food & Dining": (25_000, 90_000, 0.85, "any"),
    "Groceries": (80_000, 350_000, 0.22, "main"),
    "Transportation": (15_000, 60_000, 0.6, "any"),
    "Shopping": (100_000, 450_000, 0.06, "main"),
    "Personal Care": (30_000, 150_000, 0.05, "any"),
    "Entertainment": (50_000, 200_000, 0.05, "any"),
    "Household": (40_000, 250_000, 0.06, "main"),
    "Health": (50_000, 300_000, 0.03, "main"),
}
vBUDGET_SHARE = {"Food & Dining": 0.32, "Groceries": 0.16, "Transportation": 0.12, "Bills & Utilities": 0.15,
                 "Shopping": 0.06, "Household": 0.04}
vUSER_CFG = {1: {"Salary": 10_500_000, "PayDay": 25, "Expected": 10_000_000, "Partner": -1_200_000, "Scale": 0.7},
             2: {"Salary": 6_800_000, "PayDay": 25, "Expected": 6_500_000, "Partner": 1_200_000, "Scale": 0.5}}
nPARTNER_TRF = 1_200_000
nFAMILY = 600_000
# kategori tambahan: (nama, tipe, tanda)
aEXTRA_CATS = [("Salary", "INCOME", "regular"), ("Bonus", "INCOME", None), ("Side Income", "INCOME", None),
               ("Family", "EXPENSE", "fixed"), ("Subscriptions", "EXPENSE", "fixed"),
               ("Bills & Utilities", "EXPENSE", "fixed")]
# cicilan: (slot, nama, jenis, cicilan, tenor, tgl jatuh tempo, mulai berapa bulan setelah mulai)
aCONTRACTS = [(1, "Kredit Motor", "LOAN", 780_000, 18, 10, 0), (1, "PayLater Belanja", "PAYLATER", 240_000, 3, 5, 2),
              (2, "Cicilan Laptop", "PAYLATER", 410_000, 6, 15, 1)]


def events(dStart: date) -> list[tuple]:
    """Kejadian khusus: (tanggal, slot, jenis, kategori, nominal, one-off, catatan)."""
    return [(dStart + timedelta(days=21), 1, "EXPENSE", "Transportation", 450_000, True, "Ganti ban motor"),
            (dStart + timedelta(days=36), 2, "INCOME", "Side Income", 1_200_000, False, "Jualan online"),
            (dStart + timedelta(days=64), 1, "INCOME", "Bonus", 2_000_000, False, "Bonus kinerja"),
            (dStart + timedelta(days=66), 1, "EXPENSE", "Shopping", 1_350_000, True, "Ganti HP"),
            (dStart + timedelta(days=97), 2, "EXPENSE", "Shopping", 600_000, True, "Kado ulang tahun")]


def sinking(dStart: date, fnAddMonths, sStartCode: str) -> list[tuple]:
    """Goal pribadi Bima: (nama, target, tenggat periode)."""
    return [("Dana Darurat", 6_000_000, fnAddMonths(sStartCode, 17)),
            ("Liburan Akhir Tahun", 2_400_000, fnAddMonths(sStartCode, 7)),
            ("Servis Motor Tahunan", 600_000, fnAddMonths(sStartCode, 3))]


def partner_back(dStart: date) -> date:
    return dStart + timedelta(days=80)


def service_paid(dStart: date) -> date:
    return dStart + timedelta(days=92)


# goal bersama pernikahan (nilai jual: pos, agenda persiapan, setoran)
sWEDDING = "Pernikahan Bima & Sari"
nWEDDING_TARGET = 55_000_000
nWEDDING_SCALE = 0.6           # anggaran template pernikahan x 0.6 (sekitar Rp 54 jt) agar sesuai penghasilan dummy
nWEDDING_MONTHS = 12            # Hari-H: 12 bulan setelah hari mulai (sebagian agenda sudah lewat)
nWEDDING_DEPOSIT = (2_300_000, 1_900_000)   # setoran bulanan (Bima, Sari)
# pembayaran DP dari uang goal: (hari ke-, nama item di template, nominal)
aWEDDING_PAY = [(75, "Sewa gedung", 3_000_000), (112, "Paket foto & video hari-H", 1_000_000)]
