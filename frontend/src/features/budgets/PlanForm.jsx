// Rencana bulanan: Expected Income, transfer ke/dari pasangan, target tabungan (Smart Savings Analyzer)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'

const vOPT_LABEL = { CONSERV: 'Conservative', RECOMM: 'Recommended', AGGRESS: 'Aggressive', CUSTOM: 'Custom' }
const vINCOME_FROM = {
  plan: 'Saved plan',
  'recurring income': 'Suggested from your recurring income',
  'last period': 'Suggested from last period’s income',
  'previous plan': 'Carried over from your last saved plan',
  none: 'No data yet; enter what you expect to receive',
}

function Analyzer({ a, sOpt, onPick, bDisabled }) {
  if (a.Count === 0)
    return (
      <p className="text-xs text-slate-500">
        Not enough data for suggestions yet. Fill in the 3 periods before go-live in Initial Setup, or use Custom.
      </p>
    )
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">
        Average of {a.Count} period{a.Count > 1 ? 's' : ''}
        {a.Limited && <span className="ml-1 rounded bg-amber-50 px-1 text-warning">Limited data</span>}: income{' '}
        {formatRp(a.AvgIncome)} − routine {formatRp(a.AvgRoutine)} = surplus {formatRp(a.AvgSurplus)} − installments this period{' '}
        {formatRp(a.DebtPlan)} = <b>{formatRp(a.Base)}</b> you can save
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {a.Options.map((o) => (
          <button
            key={o.Key}
            type="button"
            disabled={bDisabled}
            onClick={() => onPick(o.Key, o.Amount)}
            className={`rounded-xl border p-3 text-left text-sm disabled:opacity-60 ${
              sOpt === o.Key ? 'border-accent bg-blue-50' : 'border-slate-200 bg-white hover:border-accent'
            }`}
          >
            <span className="block text-xs text-slate-500">
              {vOPT_LABEL[o.Key]} · {o.Pct}% of what is left
            </span>
            <span className="block font-semibold text-primary">{formatRp(o.Amount)}</span>
            {o.BelowGoals && <span className="block text-xs text-warning">Below what your goals need</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

// Hitungan langsung saat mengetik: pemasukan ± pasangan − cicilan − tabungan − kekurangan periode lalu
// (+ sisa periode lalu yang dibawa) = jatah belanja. Minus = peringatan (tidak diblokir; kadang memang disengaja).
function PlanCheck({ vData, sIncome, sSave }) {
  const c = vData.Cap
  const nPartner = Number(c.PartnerBasis || 0) // otomatis: rata-rata 3 periode (kirim) / aktual (terima)
  const nCarry = Number(c.CarryIn || 0)
  const nLeft = Number(sIncome || 0) + nPartner - c.DebtPlan - Number(sSave || 0) - c.Penalty + nCarry
  const sWho = vData.PartnerName || 'partner'
  const aParts = [
    `income ${formatRp(Number(sIncome || 0))}`,
    nPartner !== 0 && `${nPartner < 0 ? '− to' : '+ from'} ${sWho} ${formatRp(Math.abs(nPartner))}`,
    c.DebtPlan > 0 && `− installments ${formatRp(c.DebtPlan)}`,
    Number(sSave || 0) > 0 && `− savings ${formatRp(Number(sSave))}`,
    c.Penalty > 0 && `− overspent last period ${formatRp(c.Penalty)}`,
    nCarry > 0 && `+ leftover carried ${formatRp(nCarry)}`,
  ].filter(Boolean)
  return (
    <div className={`rounded-xl p-3 text-sm ${nLeft < 0 ? 'bg-red-50 text-danger' : 'bg-surface text-slate-700'}`}>
      <p className="text-xs text-slate-500">{aParts.join(' ')}</p>
      <p className="font-semibold">
        = {formatRp(nLeft)} left for everyday spending
      </p>
      {nLeft < 0 && (
        <p className="mt-1 text-xs">
          Your plan is {formatRp(-nLeft)} more than your income. Lower the savings target, or make sure the gap is
          covered from savings.
        </p>
      )}
    </div>
  )
}

export default function PlanForm({ vData, onSaved }) {
  const toast = useToast()
  const p = vData.Plan
  const a = vData.Analyzer
  const nTrf = Number(p.PlannedPartner)
  const [sIncome, setIncome] = useState(String(p.ExpectedIncome ?? ''))
  const [sOpt, setOpt] = useState(p.SaveOption || 'CUSTOM')
  const [sSave, setSave] = useState(p.SavingsTarget != null ? String(p.SavingsTarget) : '')
  const [bBusy, setBusy] = useState(false)
  const bEdit = vData.CanEdit
  const nMinSave = Number(a.MinSave)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/budgets/${vData.Period}/plan`, {
        sMethod: 'PUT',
        vBody: {
          expectedIncome: sIncome || '0',
          plannedPartner: String(nTrf), // tidak dipakai lagi: partner dihitung otomatis dari rata-rata 3 periode
          savingsTarget: sSave || '0',
          saveOption: sOpt,
        },
      })
      toast.success('Plan saved')
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="text-base font-semibold text-primary">Plan for {vData.PeriodInfo.Label}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyInput sLabel="Expected income" sValue={sIncome} onChange={setIncome} disabled={!bEdit} sHint={vINCOME_FROM[p.IncomeFrom]} />
        <div>
          <span className="text-sm font-medium text-slate-700">
            Transfer with {vData.Owner === 'me' ? vData.PartnerName || 'partner' : 'partner'} (automatic)
          </span>
          <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            {nTrf < 0 ? 'You send' : nTrf > 0 ? 'You receive' : 'Net transfer'} ≈ <b>{formatRp(Math.abs(nTrf))}</b> / period
          </p>
          <span className="mt-1 block text-xs text-slate-500">
            Net average of last 3 periods (received − sent).{' '}
            {nTrf < 0
              ? 'Set aside from the start of the period; if you send more, the larger amount is used.'
              : 'Money you receive is counted only after it arrives.'}{' '}
            This period so far: {Number(vData.Cap.ActualPartner) < 0 ? 'sent' : 'received'} {formatRp(Math.abs(Number(vData.Cap.ActualPartner || 0)))} net.
          </span>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-surface p-4">
        <p className="text-sm font-semibold text-slate-700">Savings target (Smart Savings Analyzer)</p>
        <p className="text-xs text-slate-600">
          Your goals need <b>{formatRp(nMinSave)}</b> this period (your part, all goals with a deadline).
        </p>
        <Analyzer a={a} sOpt={sOpt} bDisabled={!bEdit} onPick={(k, n) => (setOpt(k), setSave(String(n)))} />
        <div className="grid gap-2 sm:grid-cols-2">
          <MoneyInput
            sLabel="Savings target this period"
            sValue={sSave}
            disabled={!bEdit}
            onChange={(v) => (setSave(v), setOpt('CUSTOM'))}
            sHint={sOpt === 'CUSTOM' ? 'Custom amount' : `${vOPT_LABEL[sOpt]} option`}
          />
          {nMinSave > 0 && Number(sSave || 0) < nMinSave && (
            <p className="self-center text-xs text-warning">
              {formatRp(nMinSave - Number(sSave || 0))} less than your goals need; some deadlines may slip.
            </p>
          )}
        </div>
      </div>

      <PlanCheck vData={vData} sIncome={sIncome} sSave={sSave} />

      {bEdit && (
        <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Saving…' : 'Save plan'}
        </button>
      )}
    </form>
  )
}
