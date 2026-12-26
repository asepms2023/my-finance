// =========================
// JADWAL BAYAR (termin) item / pos tanpa rincian
// - TermsBox: tabel termin (nominal, jatuh tempo, terbayar, status) + "Bayar termin ini"
// - TermsForm: atur termin (Rp atau %, jatuh tempo); termin terakhir selalu = sisa
// Pembayaran yang tertaut dibagikan otomatis ke termin dari yang paling awal (dihitung di server).
// =========================
import { useState } from 'react'
import { apiFetch } from '../../../shared/api.service.js'
import { fmtDate } from '../../../shared/dates.js'
import MoneyInput from '../../../shared/MoneyInput.jsx'
import { formatRp } from '../../../shared/money.js'
import Sheet from '../../../shared/Sheet.jsx'
import { useToast } from '../../../shared/Toast.jsx'
import { t } from '../../../i18n/index.js'

function termState(x) {
  if (x.Status === 'Paid') return ['bg-success-soft text-success', t('payPaid')]
  if (x.Late) return ['bg-danger-soft text-danger', x.DaysLeft === -1 ? t('agLateOne') : t('agLateN', { n: -x.DaysLeft })]
  if (x.DaysLeft <= 7) return ['bg-warning-soft text-warning', x.DaysLeft === 0 ? t('agToday') : t('termDueIn', { n: x.DaysLeft })]
  if (x.Status === 'Partial') return ['bg-warning-soft text-warning', t('payPartial')]
  return ['bg-sunken text-muted', t('payNone')]
}

// keterangan singkat di bawah nama item: termin berikutnya
export function NextTermNote({ v }) {
  const x = v.NextTerm
  if (!x) return v.Terms?.length ? <span className="block text-success">{t('termAllPaid')}</span> : null
  const sTone = x.Late ? 'text-danger' : x.DaysLeft <= 7 ? 'text-warning' : 'text-body'
  return (
    <span className={`block font-semibold ${sTone}`}>
      {t('termNext', { name: x.Name, amount: formatRp(x.Amount), date: fmtDate(x.Due) })}
      {x.Late ? ` · ${t('agLate').toLowerCase()}` : ''}
    </span>
  )
}

export function TermsBox({ v, bCanEdit, onPay, onEditTerms, bCompact }) {
  if (!v.Terms?.length) return null
  const nPaid = v.Terms.reduce((s, x) => s + x.Paid, 0)
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-panel text-xs">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 bg-sunken px-3 py-1.5 text-muted">
        <b className="text-body">{t('termsTitle')}</b>
        <span>
          {t(v.TermsBase === 'deal' ? 'termsBaseDeal' : 'termsBaseBudget', { amount: formatRp(v.Terms.reduce((s, x) => s + x.Amount, 0)) })} · {t('termsN', { n: v.Terms.length })}
          {nPaid > 0 && <span className="text-success"> · {t('termsPaidSoFar', { amount: formatRp(nPaid) })}</span>}
        </span>
        {bCanEdit && onEditTerms && (
          <button type="button" className="ml-auto cursor-pointer text-link hover:underline" onClick={() => onEditTerms(v)}>{t('termsEdit')}</button>
        )}
      </div>
      {v.TermsOver && <p className="bg-warning-soft px-3 py-1.5 text-warning">⚠ {t('termsOverNote')}</p>}
      {v.Terms.map((x) => {
        const [sCls, sTxt] = termState(x)
        return (
          <div key={x.No} className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-3 py-1.5 ${bCompact ? '' : 'sm:flex-nowrap'}`}>
            <span className="w-4 text-faint">{x.No}</span>
            <span className="min-w-0 flex-1 font-medium text-ink">
              {x.Name}
              {x.Mode === 'PCT' && <span className="ml-1 font-normal text-muted">({x.Value}%)</span>}
              {x.Mode === 'REST' && v.Terms.length > 1 && <span className="ml-1 font-normal text-muted">({t('termRestShort')})</span>}
            </span>
            <span className="tabular-nums">{formatRp(x.Amount)}</span>
            <span className="text-muted">{fmtDate(x.Due)}</span>
            {x.Paid > 0 && x.Status !== 'Paid' && <span className="text-muted tabular-nums">{t('ppPaid')} {formatRp(x.Paid)}</span>}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${sCls}`}>{sTxt}</span>
            {bCanEdit && x.Status !== 'Paid' && v.Status !== 'CANCELLED' && (
              <button type="button" className="cursor-pointer font-semibold whitespace-nowrap text-link hover:underline" onClick={() => onPay(v, x.Remaining, `${x.Name} · ${v.Name}`)}>
                {t('termPayThis')}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

const newRow = (sName, sMode, sVal, sDue) => ({ name: sName, mode: sMode, value: sVal, due: sDue })
// jadwal baru: pelunasan default = Hari-H (bisa diubah)
const toRows = (v, sEvent) =>
  v.Terms?.length
    ? v.Terms.map((x) => newRow(x.Name, x.Mode === 'REST' ? 'RP' : x.Mode, x.Mode === 'REST' ? '' : String(x.Value ?? ''), x.Due))
    : [newRow('DP', 'PCT', '30', ''), newRow(t('termRestName'), 'RP', '', sEvent || '')]

export function TermsForm({ v, vData, onClose, onSaved }) {
  const toast = useToast()
  const nBase = v.Deal ?? v.Budget
  const [aRows, setRows] = useState(() => toRows(v, vData.EventDate))
  const [bBusy, setBusy] = useState(false)
  const set = (i, k, x) => setRows((a) => a.map((r, j) => (j === i ? { ...r, [k]: x } : r)))
  const amountOf = (r) => (r.mode === 'PCT' ? Math.round((nBase * (Number(String(r.value).replace(',', '.')) || 0)) / 100) : Number(r.value) || 0)
  const nFixed = aRows.slice(0, -1).reduce((s, r) => s + amountOf(r), 0)
  const nRest = nBase - nFixed
  const bOver = nRest < 0
  const nPaid = v.Paid || 0

  function preset(s) {
    const sEvt = vData.EventDate || ''
    if (s === 'dp') setRows([newRow('DP', 'PCT', '30', ''), newRow(t('termRestName'), 'RP', '', sEvt)])
    else setRows([newRow(t('termNth', { n: 1 }), 'PCT', '33.33', ''), newRow(t('termNth', { n: 2 }), 'PCT', '33.33', ''), newRow(t('termNth', { n: 3 }), 'RP', '', sEvt)])
  }
  async function save(aOut) {
    setBusy(true)
    try {
      await apiFetch(`/goals/items/${v.ItemId}/terms`, {
        sMethod: 'PUT',
        vBody: { terms: aOut.map((r, i) => ({ name: r.name, due: r.due, ...(i < aOut.length - 1 ? { mode: r.mode, value: r.value } : {}) })) },
      })
      toast.success(t('saved'))
      onSaved()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }
  // alasan tombol Simpan belum aktif (ditampilkan, bukan diam saja)
  const aMissing = [
    ...(aRows.some((r) => !r.name.trim()) ? [t('termMissName')] : []),
    ...(aRows.some((r, i) => i < aRows.length - 1 && !(Number(String(r.value).replace(',', '.')) > 0)) ? [t('termMissAmount')] : []),
    ...(aRows.some((r) => !r.due) ? [t('termMissDue', { names: aRows.filter((r) => !r.due).map((r, i) => r.name.trim() || `#${i + 1}`).join(', ') })] : []),
  ]
  const bOk = aMissing.length === 0

  const sGrid = 'sm:grid sm:grid-cols-[24px_minmax(0,1.2fr)_92px_minmax(0,1.1fr)_160px_28px] sm:items-start sm:gap-3'
  return (
    <Sheet sTitle={`${t('termsSet')} · ${v.Name}`} onClose={onClose} sWidth="sm:max-w-3xl" bStatic>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl bg-sunken px-4 py-3">
          <span className="text-muted">{t(v.Deal != null ? 'termsBaseDealShort' : 'termsBaseBudgetShort')}</span>
          <b className="text-base text-heading tabular-nums">{formatRp(nBase)}</b>
          {v.Deal == null && <span className="w-full text-xs text-muted">{t('termsBaseBudgetNote')}</span>}
          {nPaid > 0 && <span className="w-full text-xs text-success">{t('termsPaidSoFar', { amount: formatRp(nPaid) })}</span>}
        </div>

        <div>
          <div className={`hidden px-1 pb-1.5 text-xs font-semibold text-muted ${sGrid}`}>
            <span>#</span>
            <span>{t('termName')}</span>
            <span>{t('termType')}</span>
            <span>{t('termValue')}</span>
            <span>{t('termDue')}</span>
            <span />
          </div>
          <div className="space-y-2 sm:space-y-0 sm:divide-y sm:divide-line sm:rounded-xl sm:border sm:border-line">
            {aRows.map((r, i) => {
              const bLast = i === aRows.length - 1
              return (
                <div key={i} className={`space-y-2 rounded-xl border border-line p-3 sm:space-y-0 sm:rounded-none sm:border-0 sm:px-3 sm:py-2.5 ${sGrid}`}>
                  <span className="hidden pt-2.5 text-xs text-faint sm:block">{i + 1}</span>
                  <label className="block">
                    <span className="mb-1 flex items-center justify-between text-xs text-muted sm:hidden">
                      {t('termName')} {i + 1}
                      {!bLast && aRows.length > 1 && (
                        <button type="button" className="cursor-pointer px-1 text-muted hover:text-danger" aria-label={t('delete')} onClick={() => setRows((a) => a.filter((_, j) => j !== i))}>
                          ✕
                        </button>
                      )}
                    </span>
                    <input className="input w-full" maxLength={60} value={r.name} onChange={(e) => set(i, 'name', e.target.value)} placeholder={t('termNamePh')} />
                  </label>
                  <div className="flex items-start gap-2 sm:contents">
                  <div className="w-24 shrink-0 sm:w-auto">
                    {bLast ? (
                      <span className="inline-flex h-[42px] items-center rounded-lg bg-sunken px-3 text-xs font-semibold text-muted sm:w-full sm:justify-center">{t('termRestTag')}</span>
                    ) : (
                      <div className="seg !flex h-[42px] sm:w-full" role="group" aria-label={t('termType')}>
                        {['RP', 'PCT'].map((k) => (
                          <button key={k} type="button" className="flex-1" aria-pressed={r.mode === k} onClick={() => set(i, 'mode', k)}>
                            {k === 'RP' ? 'Rp' : '%'}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    {bLast ? (
                      <div className={`input flex w-full items-center justify-end !bg-sunken font-semibold tabular-nums ${bOver ? '!border-danger text-danger' : 'text-heading'}`}>
                        {formatRp(nRest)}
                      </div>
                    ) : r.mode === 'PCT' ? (
                      <>
                        <span className="relative block">
                          <input className="input w-full pr-9 text-right" inputMode="decimal" value={r.value} onChange={(e) => set(i, 'value', e.target.value)} aria-label={t('termValue')} />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">%</span>
                        </span>
                        <span className="mt-1 block text-right text-xs text-muted tabular-nums">= {formatRp(amountOf(r))}</span>
                      </>
                    ) : (
                      <span className="block [&>label>div]:!mt-0">
                        <MoneyInput sLabel="" sValue={r.value} onChange={(s2) => set(i, 'value', s2)} aria-label={t('termValue')} />
                      </span>
                    )}
                    {bLast && <span className="mt-1 block text-right text-xs text-muted">{t('termRestHint')}</span>}
                  </div>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-xs text-muted sm:hidden">{t('termDue')}</span>
                    <input type="date" className={`input w-full ${!r.due ? '!border-warning' : ''}`} value={r.due} onChange={(e) => set(i, 'due', e.target.value)} aria-label={t('termDue')} />
                  </label>
                  <span className="hidden sm:block sm:pt-2">
                    {!bLast && aRows.length > 1 && (
                      <button type="button" className="cursor-pointer px-1 text-muted hover:text-danger" aria-label={t('delete')} onClick={() => setRows((a) => a.filter((_, j) => j !== i))}>
                        ✕
                      </button>
                    )}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {aRows.length < 12 && (
            <button type="button" className="btn btn-sm" onClick={() => setRows((a) => [...a.slice(0, -1), newRow('', 'RP', '', ''), a[a.length - 1]])}>
              + {t('termAdd')}
            </button>
          )}
          <span className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted">
            {t('termQuick')}
            <button type="button" className="btn btn-sm" onClick={() => preset('dp')}>{t('termPresetDp')}</button>
            <button type="button" className="btn btn-sm" onClick={() => preset('3')}>{t('termPreset3')}</button>
          </span>
        </div>

        <div className={`flex items-center justify-between rounded-xl px-4 py-3 ${bOver ? 'bg-danger-soft' : 'bg-success-soft'}`}>
          <span className="font-medium text-body">{t('termTotal')}</span>
          <b className={`tabular-nums ${bOver ? 'text-danger' : 'text-success'}`}>{bOver ? t('termOver', { amount: formatRp(-nRest) }) : `${formatRp(nBase)} ✓`}</b>
        </div>
        <p className="text-xs text-muted">{t('termsHint')}</p>

        {aMissing.length > 0 && <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{t('termMissing')} {aMissing.join(' · ')}</p>}
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          {v.Terms?.length > 0 && (
            <button type="button" className="btn text-danger" disabled={bBusy} onClick={() => save([])}>{t('termsClear')}</button>
          )}
          <span className="ml-auto flex gap-2">
            <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
            <button type="button" className="btn btn-primary" disabled={bBusy || !bOk || bOver} onClick={() => save(aRows)}>{bBusy ? t('saving') : t('save')}</button>
          </span>
        </div>
      </div>
    </Sheet>
  )
}
