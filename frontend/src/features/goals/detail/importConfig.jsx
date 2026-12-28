// =========================
// IMPOR EXCEL - pengaturan bawaan impor rincian anggaran (kolom, aturan) & ingatan pemetaan kolom per judul
// Dipecah dari ImportSheet.jsx (< 350 baris per file)
// =========================
import { t } from '../../../i18n/index.js'
import { formatRp } from '../../../shared/money.js'
import { aFIELDS, aSINGLE, guessField } from './importWords.js'

export const sMAPKEY = 'myf.importMap:'

export const readMap = (aHead) => {
  try {
    const s = window.localStorage.getItem(sMAPKEY + aHead.join('|'))
    return s ? JSON.parse(s) : null
  } catch {
    return null
  }
}

export const saveMap = (aHead, aMap) => {
  try {
    window.localStorage.setItem(sMAPKEY + aHead.join('|'), JSON.stringify(aMap))
  } catch {
    /* penyimpanan browser tidak tersedia: tebakan dipakai lagi lain kali */
  }
}

export const cellText = (v) => (v == null ? '' : String(v))

export const vRES = {
  NEW: ['bg-success-soft text-success', 'impNew'],
  UPDATE: ['bg-info-soft text-link', 'impUpdate'],
  SAME: ['bg-sunken text-muted', 'impSame'],
  ERROR: ['bg-danger-soft text-danger', 'impError'],
  SKIP: ['bg-sunken text-faint', 'impSkip'],
}

// Konfigurasi bawaan = import anggaran. Persiapan memberi vCfg sendiri (endpoint, field, tebakan, kolom periksa).
export const vBUDGET = {
  sBase: 'import',
  aFields: aFIELDS,
  aSingle: aSINGLE,
  guess: guessField,
  bPos: true,
  bSplit: true,
  sTitle: 'impTitle',
  aRules: ['impRule1', 'impRule2', 'impRule3'],
  sMapHint: 'impMapHint',
  sCheckHint: 'impCheckHint',
  hasName: (aMap) => aMap.includes('item') || aMap.includes('group') || aMap.includes('pos'),
  sNeedName: 'impNeedName',
  aCols: ['impResult', 'kindPos', 'kindGroup', 'colJenis', 'kindItem', 'itemBudget', 'itemEstimate', 'itemDeal', 'impNote'],
  aRight: [5, 6, 7],
  cells: (r) => [
    r.Pos || '–',
    r.Group || '–',
    r.Jenis || '–',
    <span key="i" className="font-medium text-ink">
      {r.Item || '—'}
      {r.Links?.length > 0 && <span className="ml-1 text-link">↗{r.Links.length > 1 ? r.Links.length : ''}</span>}
    </span>,
    r.Budget != null ? formatRp(r.Budget) : '–',
    r.Estimate != null ? formatRp(r.Estimate) : '–',
    r.Deal != null ? formatRp(r.Deal) : '–',
  ],
}

// alasan per baris di pratinjau impor (berubah / baru / dilewati)
export function whyText(r, vCfg) {
  if (r.Result === 'UPDATE') return r.Changes.map((c) => t(`${vCfg.sFieldPrefix || 'impF_'}${c.Field}`)).join(', ')
  if (r.Result === 'NEW' && r.Missing?.length) return t('impWillCreate', { names: r.Missing.join(', ') })
  if (!r.Why) return ''
  if (r.Why === 'badValue') return t('impBadValue', { cols: r.Cols.map((c) => t(`${vCfg.sFieldPrefix || 'impF_'}${c}`)).join(', ') })
  if (r.Why === 'dupInFile') return t('impDupInFile', { row: r.First })
  if (r.Why === 'parentIsItem') return t('impParentIsItem', { name: r.Parent })
  if (r.Why === 'noTitle') return t('impWhy_noTitle')
  return t(`impWhy_${r.Why}`)
}
