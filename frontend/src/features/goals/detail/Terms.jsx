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
const toRows = (v) =>
  v.Terms?.length
    ? v.Terms.map((x) => newRow(x.Name, x.Mode === 'REST' ? 'RP' : x.Mode, x.Mode === 'REST' ? '' : String(x.Value ?? ''), x.Due))
    : [newRow('DP', 'PCT', '30', ''), newRow(t('termRestName'), 'RP', '', '')]

export function TermsForm({ v, vData, onClose, onSaved }) {
  const toast = useToast()
  const nBase = v.Deal ?? v.Budget
  const [aRows, setRows] = useState(() => toRows(v))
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
  const bOk = aRows.every((r) => r.name.trim() && r.due) && aRows.slice(0, -1).every((r) => Number(String(r.value).replace(',', '.')) > 0)

  return (
    <Sheet sTitle={`${t('termsSet')} · ${v.Name}`} onClose={onClose} sWidth="sm:max-w-2xl" bStatic>
      <div className="space-y-3 text-sm">
        <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-muted">
          {t(v.Deal != null ? 'termsBaseDealLong' : 'termsBaseBudgetLong', { amount: formatRp(nBase) })}
          {nPaid > 0 && ` ${t('termsPaidSoFar', { amount: formatRp(nPaid) })}.`}
        </p>
        <div className="space-y-2">
          {aRows.map((r, i) => {
            const bLast = i === aRows.length - 1
            return (
              <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1.2fr_1.4fr_1fr_auto] sm:items-end sm:border-0 sm:p-0">
                <label className="col-span-2 block sm:col-span-1">
                  {i === 0 && <span className="hidden text-xs text-muted sm:block">{t('termName')}</span>}
                  <input className="input mt-0.5 w-full" maxLength={60} value={r.name} onChange={(e) => set(i, 'name', e.target.value)} placeholder={t('termName')} />
                </label>
                <div className="col-span-2 sm:col-span-1">
                  {i === 0 && <span className="hidden text-xs text-muted sm:block">{t('termAmount')}</span>}
                  {bLast ? (
                    <div className={`input mt-0.5 flex w-full items-center justify-between !bg-sunken ${bOver ? '!border-danger' : ''}`}>
                      <span className="text-muted">{t('termRest')}</span>
                      <b className={`tabular-nums ${bOver ? 'text-danger' : ''}`}>{formatRp(nRest)}</b>
                    </div>
                  ) : (
                    <div className="mt-0.5 flex gap-1">
                      <select className="input !w-16 !px-2" value={r.mode} onChange={(e) => set(i, 'mode', e.target.value)} aria-label={t('termType')}>
                        <option value="RP">Rp</option>
                        <option value="PCT">%</option>
                      </select>
                      {r.mode === 'PCT' ? (
                        <span className="relative flex-1">
                          <input className="input w-full pr-28" inputMode="decimal" value={r.value} onChange={(e) => set(i, 'value', e.target.value)} />
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted tabular-nums">{formatRp(amountOf(r))}</span>
                        </span>
                      ) : (
                        <span className="flex-1 [&>label>div]:!mt-0">
                          <MoneyInput sLabel="" sValue={r.value} onChange={(s2) => set(i, 'value', s2)} aria-label={t('termAmount')} />
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <label className="block">
                  {i === 0 && <span className="hidden text-xs text-muted sm:block">{t('termDue')}</span>}
                  <input type="date" className="input mt-0.5 w-full" value={r.due} onChange={(e) => set(i, 'due', e.target.value)} aria-label={t('termDue')} />
                </label>
                <button
                  type="button"
                  className={`mb-1 cursor-pointer self-end px-1 text-muted hover:text-danger ${aRows.length > 1 && !bLast ? '' : 'invisible'}`}
                  aria-label={t('delete')}
                  onClick={() => setRows((a) => a.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {aRows.length < 12 && (
            <button type="button" className="cursor-pointer font-semibold text-link" onClick={() => setRows((a) => [...a.slice(0, -1), newRow('', 'RP', '', ''), a[a.length - 1]])}>
              + {t('termAdd')}
            </button>
          )}
          <span className="ml-auto text-muted">
            {t('termQuick')}{' '}
            <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => preset('dp')}>{t('termPresetDp')}</button>
            {' · '}
            <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => preset('3')}>{t('termPreset3')}</button>
          </span>
        </div>
        <div className="flex justify-between border-t border-line pt-2 text-sm">
          <span>{t('termTotal')}</span>
          <b className={bOver ? 'text-danger' : 'text-success'}>{bOver ? t('termOver', { amount: formatRp(-nRest) }) : `${formatRp(nBase)} ✓`}</b>
        </div>
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{t('termsHint')}</p>
        <div className="flex flex-wrap gap-2">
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
