// =========================
// MENU UTAMA (Kode menu AHM-IT-STD-GEN: Kode Aplikasi + Running Number)
// Dikelompokkan per alur kerja; nomor = urutan pemakaian. Kode menu tetap (tidak ikut urutan tampil).
// =========================
export const aMENU_GROUPS = [
  {
    sKey: 'home',
    sTitle: null, // tanpa judul grup: halaman utama
    aItems: [{ sCode: 'MYFFAFIN001', sPath: '/overview', sLabel: 'Overview' }],
  },
  {
    sKey: 'setup',
    sTitle: 'Setup (once)',
    aItems: [
      { sCode: 'MYFFAFIN010', sPath: '/settings', sLabel: 'Users & Settings', sHint: 'Go-live, Initial Setup' },
      { sCode: 'MYFFAFIN006', sPath: '/wallets', sLabel: 'Wallets & Accounts' },
    ],
  },
  {
    sKey: 'plan',
    sTitle: 'Plan the month',
    aItems: [
      { sCode: 'MYFFAFIN004', sPath: '/installments', sLabel: 'Installments & Bills' },
      { sCode: 'MYFFAFIN008', sPath: '/savings', sLabel: 'Savings Goals' },
      { sCode: 'MYFFAFIN007', sPath: '/budgets', sLabel: 'Budgets & Expense Cap' },
    ],
  },
  {
    sKey: 'daily',
    sTitle: 'Day to day',
    aItems: [
      { sCode: 'MYFFAFIN002', sPath: '/transactions', sLabel: 'Income & Expense' },
      { sCode: 'MYFFAFIN003', sPath: '/transfers', sLabel: 'Transfers' },
      { sCode: 'MYFFAFIN005', sPath: '/paylater-advisor', sLabel: 'PayLater Advisor' },
    ],
  },
  {
    sKey: 'close',
    sTitle: 'Month end',
    aItems: [{ sCode: 'MYFFAFIN009', sPath: '/closing', sLabel: 'Period Closing' }],
  },
]

// Nomor urut alur (grup tanpa judul tidak diberi nomor)
let nNo = 0
for (const vGroup of aMENU_GROUPS) {
  for (const vItem of vGroup.aItems) vItem.nNo = vGroup.sTitle ? ++nNo : null
}

export const aMENU = aMENU_GROUPS.flatMap((vGroup) => vGroup.aItems)
