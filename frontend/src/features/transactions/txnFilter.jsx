// =========================
// FILTER "MY TRANSACTIONS" + label sumber
// Filter: cari (kategori, dompet, catatan, sumber, nominal) + Kategori / Dompet / Sumber + rentang tanggal (From–To).
// Tanggal dibatasi ke periode yang sedang dibuka; satu hari saja = isi From dan To dengan tanggal yang sama.
// =========================
import { } from 'react'
import FilterBar from '../../shared/FilterBar.jsx'
import { countOptions, inSel, sortWith, textMatch } from '../../shared/filterUtils.js'
import { formatRp } from '../../shared/money.js'
import { lazy, t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'

export const vSOURCE = lazy(() => ({
  INSTALLMENT: t('installment'),
  INSTALLPAY: t('installmentPaidEarly'),
  TRFFEE: t('transferFee'),
  RECUR: t('recurring'),
  SPLIT: t('splitBill2'),
  GOALSPEND: t('fromSavings'),
  PARTNERTRF: t('partnerTransfer'),
  SETTLE: t('splitBillPayback'),
}))
export const bIn = (v) => v.Type === 'INCOME' || v.Type === 'TRANSFER_IN'
export const sourceLabel = (s) => (s === 'MANUAL' ? t('manual') : vSOURCE[s] || s)
export const walletLabel = (v) => v.Wallet || t('noWallet2')

// Jumlah masuk/keluar (transaksi VOID tidak dihitung)
export function sumInOut(aItems) {
  const aLive = aItems.filter((v) => v.Status !== 'VOID')
  const nIn = aLive.filter(bIn).reduce((n, v) => n + Number(v.Amount), 0)
  const nOut = aLive.filter((v) => !bIn(v)).reduce((n, v) => n + Number(v.Amount), 0)
  return { nIn, nOut }
}

export function useTxnFilter(aItems, vPeriod) {
  const [sText, setText] = useSticky('txn.text', '')
  const [aCat, setCat] = useSticky('txn.cat', [])
  const [aWallet, setWallet] = useSticky('txn.wallet', [])
  const [aSource, setSource] = useSticky('txn.source', [])
  const [sSort, setSort] = useSticky('txn.sort', 'date-desc')
  // Rentang tanggal milik periode tertentu: kosong lagi saat pindah periode
  const sPer = `${vPeriod?.Start}-${vPeriod?.End}`
  const [vRange, setRange] = useSticky('txn.range', { sPer, sFrom: '', sTo: '' })
  const sFrom = vRange.sPer === sPer ? vRange.sFrom : ''
  const sTo = vRange.sPer === sPer ? vRange.sTo : ''
  // pembaruan fungsional: "Clear filters" mengosongkan From lalu To berurutan tanpa saling menimpa
  const keep = (r, k) => (r.sPer === sPer ? r[k] : '')
  const setFrom = (s) => setRange((r) => ({ sPer, sFrom: s, sTo: keep(r, 'sTo') }))
  const setTo = (s) => setRange((r) => ({ sPer, sFrom: keep(r, 'sFrom'), sTo: s }))
  const aShown = sortWith(
    aItems.filter(
      (v) =>
        inSel(aCat, v.Category) &&
        inSel(aWallet, walletLabel(v)) &&
        inSel(aSource, v.Source) &&
        (!sFrom || v.Date >= sFrom) &&
        (!sTo || v.Date <= sTo) &&
        textMatch(sText, [v.Category, walletLabel(v), v.Note, sourceLabel(v.Source), v.Amount]),
    ),
    {
      'date-asc': (x, y) => String(x.Date).localeCompare(String(y.Date)),
      'amt-desc': (x, y) => Number(y.Amount) - Number(x.Amount),
      'amt-asc': (x, y) => Number(x.Amount) - Number(y.Amount),
    },
    sSort,
  )
  const { nIn, nOut } = sumInOut(aShown)
  // From tidak boleh melewati To (dan sebaliknya): batas ikut menyesuaikan
  const sMin = vPeriod?.Start
  const sMax = vPeriod?.End
  const bar = aItems.length > 0 && (
    <FilterBar
      sText={sText}
      onText={setText}
      sPlaceholder={t('searchNoteCategoryAmount')}
      nShown={aShown.length}
      nTotal={aItems.length}
      aSelects={[
        { sKey: 'cat', sLabel: t('category'), aValue: aCat, onChange: setCat, aOptions: countOptions(aItems, (v) => v.Category) },
        { sKey: 'wallet', sLabel: t('wallet'), aValue: aWallet, onChange: setWallet, aOptions: countOptions(aItems, walletLabel) },
        { sKey: 'source', sLabel: t('source'), aValue: aSource, onChange: setSource, aOptions: countOptions(aItems, (v) => v.Source, sourceLabel) },
      ]}
      vSort={{
        sValue: sSort,
        onChange: setSort,
        aOptions: [
          ['date-desc', t('sortDateDesc')],
          ['date-asc', t('sortDateAsc')],
          ['amt-desc', t('sortAmountDesc')],
          ['amt-asc', t('sortAmountAsc')],
        ],
      }}
      aDates={[
        { sKey: 'from', sLabel: t('from'), sValue: sFrom, onChange: setFrom, sMin, sMax: sTo || sMax },
        { sKey: 'to', sLabel: t('to'), sValue: sTo, onChange: setTo, sMin: sFrom || sMin, sMax },
      ]}
    >
      {nIn > 0 && <span className="text-success">{t('in2')} {formatRp(nIn)}</span>}
      {nOut > 0 && <span className="text-danger">{t('out2')} {formatRp(nOut)}</span>}
    </FilterBar>
  )
  return { aShown, bar }
}
