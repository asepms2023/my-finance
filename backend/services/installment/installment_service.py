# =========================
# INSTALLMENTS & BILLS (BRD 6.4, 6.10 langkah 4, Formula C, D, G) - pintu masuk
# Isi dipecah ke beberapa file agar mudah dibaca:
#   installment_common.py   - nominal & sisa tagihan, Debt Plan, pengakuan expense, urutan bayar, bunga
#   installment_contract.py - kontrak & jadwal
#   installment_bill.py     - Confirm, Record Payment, Void Payment
#   installment_view.py     - data untuk halaman (tagihan, kontrak, detail, opsi form)
# Ringkas aturan:
#   1) Confirm = menetapkan nominal tagihan (tidak mengubah saldo dompet); Undo confirm mengembalikannya
#   2) Pay = uang keluar dari dompet; cicilan dibayar berurutan
#   3) Expense: pembayaran sebelum jatuh tempo diakui di bulan bayarnya (INSTALLPAY),
#      sisanya di bulan jatuh tempo (INSTALLMENT)
# =========================
from services.installment.installment_bill import confirm_bill, record_payment, unconfirm_bill, void_payment
from services.installment.installment_common import (
    _sync_recognition, debt_outstanding, debt_plan, nMAX_TENOR,
)
from services.installment.installment_contract import (
    cancel_contract, close_early, count_due_before_golive, create_contract, update_contract,
)
from services.installment.installment_view import bills_view, contract_detail, contracts_view, form_options

__all__ = [
    "bills_view", "cancel_contract", "close_early", "confirm_bill", "contract_detail", "contracts_view",
    "count_due_before_golive", "create_contract", "debt_outstanding", "debt_plan", "form_options", "nMAX_TENOR",
    "record_payment", "unconfirm_bill", "update_contract", "void_payment", "_sync_recognition",
]
