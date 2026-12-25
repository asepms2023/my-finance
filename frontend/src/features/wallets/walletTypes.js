import { lazy, t } from '../../i18n/index.js'
// Jenis dompet (label + warna badge) dan isi awal form dompet
export const vTYPE = lazy(() => ({
  CASH: { sLabel: t('cash'), sCls: 'bg-success-soft text-success' },
  CASHLESS: { sLabel: t('bankEWallet2'), sCls: 'bg-info-soft text-link' },
  CREDIT: { sLabel: t('creditCard'), sCls: 'bg-warning-soft text-warning' },
}))

export const vEMPTY = { name: '', type: 'CASHLESS', initialBalance: '', creditLimit: '', dueDay: '', isSavings: false }
