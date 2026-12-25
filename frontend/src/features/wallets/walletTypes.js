// Jenis dompet (label + warna badge) dan isi awal form dompet
export const vTYPE = {
  CASH: { sLabel: 'Cash', sCls: 'bg-success-soft text-success' },
  CASHLESS: { sLabel: 'Bank / E-wallet', sCls: 'bg-info-soft text-link' },
  CREDIT: { sLabel: 'Credit card', sCls: 'bg-warning-soft text-warning' },
}

export const vEMPTY = { name: '', type: 'CASHLESS', initialBalance: '', creditLimit: '', dueDay: '', isSavings: false }
