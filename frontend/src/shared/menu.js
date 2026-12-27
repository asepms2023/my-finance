// =========================
// MENU UTAMA (Kode menu AHM-IT-STD-GEN: Kode Aplikasi + Running Number)
// Dikelompokkan per alur kerja; nomor = urutan pemakaian. Kode menu tetap (tidak ikut urutan tampil).
// =========================
export const aMENU_GROUPS = [
  {
    sKey: 'home',
    sTitle: null, // tanpa judul grup: halaman utama
    aItems: [{ sCode: 'MYFFAFIN001', sPath: '/overview', sIcon: 'home', sLabel: 'Overview' }],
  },
  {
    sKey: 'setup',
    sTitle: 'Setup (once)',
    aItems: [
      { sCode: 'MYFFAFIN010', sPath: '/settings', sIcon: 'settings', sLabel: 'Users & Settings', sHint: 'Go-live, Initial Setup' },
      { sCode: 'MYFFAFIN006', sPath: '/wallets', sIcon: 'wallet', sLabel: 'Wallets & Accounts' },
    ],
  },
  {
    sKey: 'plan',
    sTitle: 'Plan the month',
    aItems: [
      { sCode: 'MYFFAFIN004', sPath: '/installments', sIcon: 'card', sLabel: 'Installments & Bills' },
      { sCode: 'MYFFAFIN008', sPath: '/savings', sIcon: 'target', sLabel: 'Savings Goals' },
      { sCode: 'MYFFAFIN007', sPath: '/budgets', sIcon: 'pie', sLabel: 'Budgets & Expense Cap', sShort: 'Budgets' },
    ],
  },
  {
    sKey: 'daily',
    sTitle: 'Day to day',
    aItems: [
      { sCode: 'MYFFAFIN002', sPath: '/transactions', sIcon: 'receipt', sLabel: 'Income & Expense' },
      { sCode: 'MYFFAFIN003', sPath: '/transfers', sIcon: 'transfer', sLabel: 'Transfers' },
      { sCode: 'MYFFAFIN005', sPath: '/paylater-advisor', sIcon: 'bulb', sLabel: 'PayLater Advisor' },
    ],
  },
  {
    sKey: 'close',
    sTitle: 'Month end',
    aItems: [{ sCode: 'MYFFAFIN009', sPath: '/closing', sIcon: 'calendar', sLabel: 'Period Closing' }],
  },
]

// Nomor urut alur (grup tanpa judul tidak diberi nomor)
let nNo = 0
for (const vGroup of aMENU_GROUPS) {
  for (const vItem of vGroup.aItems) vItem.nNo = vGroup.sTitle ? ++nNo : null
}

export const aMENU = aMENU_GROUPS.flatMap((vGroup) => vGroup.aItems)
