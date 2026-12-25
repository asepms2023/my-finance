// =========================
// FILTER "MY TRANSACTIONS" + label sumber
// Filter: cari (kategori, dompet, catatan, sumber, nominal) + Kategori / Dompet / Sumber + rentang tanggal (From–To).
// Tanggal dibatasi ke periode yang sedang dibuka; satu hari saja = isi From dan To dengan tanggal yang sama.
// =========================
import { useState } from 'react'
import FilterBar from '../../shared/FilterBar.jsx'
import { distinctOptions, textMatch } from '../../shared/filterUtils.js'
import { formatRp } from '../../shared/money.js'
import { lazy, t } from '../../i18n/index.js'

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
  const [sText, setText] = useState('')
  const [sCat, setCat] = useState('')
  const [sWallet, setWallet] = useState('')
  const [sSource, setSource] = useState('')
  // Rentang tanggal milik periode tertentu: kosong lagi saat pindah periode
  const sPer = `${vPeriod?.Start}-${vPeriod?.End}`
  const [vRange, setRange] = useState({ sPer, sFrom: '', sTo: '' })
  const sFrom = vRange.sPer === sPer ? vRange.sFrom : ''
  const sTo = vRange.sPer === sPer ? vRange.sTo : ''
  // pembaruan fungsional: "Clear filters" mengosongkan From lalu To berurutan tanpa saling menimpa
  const keep = (r, k) => (r.sPer === sPer ? r[k] : '')
  const setFrom = (s) => setRange((r) => ({ sPer, sFrom: s, sTo: keep(r, 'sTo') }))
  const setTo = (s) => setRange((r) => ({ sPer, sFrom: keep(r, 'sFrom'), sTo: s }))
  const aShown = aItems.filter(
    (v) =>
      (!sCat || v.Category === sCat) &&
      (!sWallet || walletLabel(v) === sWallet) &&
      (!sSource || v.Source === sSource) &&
      (!sFrom || v.Date >= sFrom) &&
      (!sTo || v.Date <= sTo) &&
      textMatch(sText, [v.Category, walletLabel(v), v.Note, sourceLabel(v.Source), v.Amount]),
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
        { sKey: 'cat', sLabel: t('category'), sValue: sCat, onChange: setCat, aOptions: distinctOptions(aItems, (v) => v.Category) },
        { sKey: 'wallet', sLabel: t('wallet'), sValue: sWallet, onChange: setWallet, aOptions: distinctOptions(aItems, walletLabel) },
        { sKey: 'source', sLabel: t('source'), sValue: sSource, onChange: setSource, aOptions: distinctOptions(aItems, (v) => v.Source, sourceLabel) },
      ]}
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
