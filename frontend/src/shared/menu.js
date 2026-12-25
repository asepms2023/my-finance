import { t } from '../i18n/index.js'
// =========================
// MENU UTAMA (Kode menu AHM-IT-STD-GEN: Kode Aplikasi + Running Number)
// Dikelompokkan per alur kerja; nomor = urutan pemakaian. Kode menu tetap (tidak ikut urutan tampil).
// =========================
export const aMENU_GROUPS = [
  {
    sKey: 'home',
    sTitle: null, // tanpa judul grup: halaman utama
    aItems: [{ sCode: 'MYFFAFIN001', sPath: '/overview', sLabel: t('overview') }],
  },
  {
    sKey: 'setup',
    sTitle: t('setupOnce'),
    aItems: [
      { sCode: 'MYFFAFIN010', sPath: '/settings', sLabel: t('usersSettings'), sHint: t('goLiveInitialSetup') },
      { sCode: 'MYFFAFIN006', sPath: '/wallets', sLabel: t('walletsAccounts') },
    ],
  },
  {
    sKey: 'plan',
    sTitle: t('planTheMonth'),
    aItems: [
      { sCode: 'MYFFAFIN004', sPath: '/installments', sLabel: t('installmentsBills') },
      { sCode: 'MYFFAFIN008', sPath: '/savings', sLabel: t('savingsGoals') },
      { sCode: 'MYFFAFIN007', sPath: '/budgets', sLabel: t('budgetsExpenseCap') },
    ],
  },
  {
    sKey: 'daily',
    sTitle: t('dayToDay'),
    aItems: [
      { sCode: 'MYFFAFIN002', sPath: '/transactions', sLabel: t('incomeExpense') },
      { sCode: 'MYFFAFIN003', sPath: '/transfers', sLabel: t('transfers') },
      { sCode: 'MYFFAFIN005', sPath: '/paylater-advisor', sLabel: t('paylaterAdvisor') },
    ],
  },
  {
    sKey: 'close',
    sTitle: t('monthEnd'),
    aItems: [{ sCode: 'MYFFAFIN009', sPath: '/closing', sLabel: t('periodClosing') }],
  },
]

// Nomor urut alur (grup tanpa judul tidak diberi nomor)
let nNo = 0
for (const vGroup of aMENU_GROUPS) {
  for (const vItem of vGroup.aItems) vItem.nNo = vGroup.sTitle ? ++nNo : null
}

export const aMENU = aMENU_GROUPS.flatMap((vGroup) => vGroup.aItems)
