// =========================
// KOLOM TABEL "MY TRANSACTIONS" + FILTER ALA EXCEL
// Tiap kolom punya jenis filter:
//   list : centang nilai (seperti AutoFilter Excel); daftar nilai mengikuti filter kolom lain
//   (Note juga daftar centang yang bisa dicari, sama seperti kolom lain)
//   num  : rentang min–max (In / Out); baris tanpa nilai di kolom itu ikut tersaring
// Satu kolom bisa diurutkan (A→Z / Z→A). Tanpa urutan = urutan asli (tanggal terbaru dulu).
// Mesin sort/filter & judul kolom dipakai bersama semua tabel: shared/table/.
// State filter disimpan di TransactionSection supaya tidak hilang saat pindah List <-> Table.
// =========================
import { fmtDate } from '../../shared/dates.js'
import { applyColFilters, applyColSort, distinctValues, isColActive, vEMPTY_COL_FILTER } from '../../shared/table/colTable.js'
import { bIn, sourceLabel, walletLabel } from './txnFilter.jsx'
import { lazy, t } from '../../i18n/index.js'

const nAmt = (v) => Number(v.Amount)

export const aCOLUMNS = lazy(() => ([
  { sKey: 'date', sLabel: t('date'), sKind: 'list', sSort: 'date', get: (v) => v.Date, fmt: (s) => fmtDate(s) },
  { sKey: 'cat', sLabel: t('category'), sKind: 'list', get: (v) => v.Category || '-' },
  { sKey: 'src', sLabel: t('source'), sKind: 'list', get: (v) => sourceLabel(v.Source) },
  { sKey: 'wallet', sLabel: t('wallet'), sKind: 'list', get: walletLabel },
  { sKey: 'note', sLabel: t('note'), sKind: 'list', get: (v) => v.Note || '', fmt: (x) => x || '–' },
  { sKey: 'in', sLabel: t('in'), sKind: 'num', bRight: true, get: (v) => (bIn(v) ? nAmt(v) : null) },
  { sKey: 'out', sLabel: t('out'), sKind: 'num', bRight: true, get: (v) => (bIn(v) ? null : nAmt(v)) },
]))

export const vEMPTY_TABLE_FILTER = vEMPTY_COL_FILTER
export { isColActive, distinctValues }

// Baris yang lolos semua filter kecuali kolom sExcept (dipakai untuk daftar centang)
export const applyFilters = (aItems, vCols, sExcept = null) => applyColFilters(aItems, aCOLUMNS, vCols, sExcept)
export const applySort = (aItems, vSort) => applyColSort(aItems, aCOLUMNS, vSort)
