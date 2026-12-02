// =========================
// INITIAL SETUP (BRD 6.10): 1 go-live, 2 dompet & saldo awal, 3 ringkasan 3 periode, 4 cicilan berjalan,
// 5 goal yang sudah berjalan, 6 Finish Setup
// =========================
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import FinishSetup from './FinishSetup.jsx'

function Step({ nNo, sTitle, bDone, children }) {
  return (
    <div className="border-l-2 border-slate-200 pb-5 pl-4 last:pb-0">
      <div className="-ml-[1.6rem] flex items-center gap-2">
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
            bDone ? 'bg-success text-white' : 'bg-slate-200 text-slate-600'
          }`}
        >
          {bDone ? '✓' : nNo}
        </span>
        <h4 className="font-semibold text-slate-800">{sTitle}</h4>
      </div>
      <div className="mt-2">{children}</div>
    </div>
  )
}

function HistoryForm({ aHistory, onSaved }) {
  const toast = useToast()
  const [vRows, setRows] = useState(() =>
    Object.fromEntries(
      aHistory.map((h) => [
        h.Code,
        {
          income: h.Mine ? String(h.Mine.Income) : '',
          routineExpense: h.Mine ? String(h.Mine.RoutineExpense) : '',
          partnerNet: h.Mine ? String(h.Mine.PartnerNet) : '',
        },
      ]),
    ),
  )
  const [bBusy, setBusy] = useState(false)
  const set = (sCode, sKey) => (sVal) => setRows((v) => ({ ...v, [sCode]: { ...v[sCode], [sKey]: sVal } }))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vData = await apiFetch('/setup/history', {
        sMethod: 'PUT',
        vBody: {
          rows: aHistory
            .filter((h) => h.Editable)
            .map((h) => ({
              periodCode: h.Code,
              // kosong = tidak diisi (bukan 0); ketiganya kosong -> ringkasan periode itu dihapus
              income: vRows[h.Code].income || null,
              routineExpense: vRows[h.Code].routineExpense || null,
              partnerNet: vRows[h.Code].partnerNet || null,
            })),
        },
      })
      toast.success('History saved')
      onSaved(vData)
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">
        <li>Each period runs from its start date to its end date (not calendar months).</li>
        <li>
          <b>Routine expense excludes installment / PayLater payments</b>. If your Excel total includes them, subtract
          them first.
        </li>
        <li>Partner transfer (net): positive if you received more from your partner, negative if you sent more.</li>
        <li>Leave all three fields of a period empty to remove its summary (empty is not the same as 0).</li>
      </ul>
      {aHistory.map((h) => (
        <fieldset key={h.Code} disabled={!h.Editable} className="rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-primary">
            {h.Label} <span className="font-normal text-slate-500">({h.Start} → {h.End})</span>
            {h.PartnerFilled && <span className="ml-2 text-xs font-normal text-success">partner filled ✓</span>}
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <MoneyInput sLabel="Total income" sValue={vRows[h.Code].income} onChange={set(h.Code, 'income')} />
            <MoneyInput
              sLabel="Routine expense"
              sValue={vRows[h.Code].routineExpense}
              onChange={set(h.Code, 'routineExpense')}
            />
            <MoneyInput
              sLabel="Partner transfer (net)"
              bAllowNegative
              sValue={vRows[h.Code].partnerNet}
              onChange={set(h.Code, 'partnerNet')}
              sHint={vRows[h.Code].partnerNet ? formatRp(vRows[h.Code].partnerNet, { bSign: true }) : ''}
            />
          </div>
        </fieldset>
      ))}
      <button
        type="submit"
        disabled={bBusy}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {bBusy ? 'Saving…' : 'Save history'}
      </button>
    </form>
  )
}

export default function InitialSetup({ GoLiveForm, nVersion }) {
  const [vSetup, setSetup] = useState(null)
  const [nLocal, setLocal] = useState(0)

  useEffect(() => {
    apiFetch('/setup').then(setSetup).catch(() => {})
  }, [nVersion, nLocal])

  if (!vSetup) return <p className="text-sm text-slate-500">Loading…</p>

  const bHistoryDone = vSetup.History.length > 0 && vSetup.History.every((h) => h.Mine)

  return (
    <div className="pl-3">
      <Step nNo={1} sTitle="Go-live date" bDone={!!vSetup.GoLive}>
        {GoLiveForm}
      </Step>

      <Step nNo={2} sTitle="Wallets & opening balances" bDone={vSetup.Wallets.Mine > 0}>
        {!vSetup.GoLive ? (
          <p className="text-sm text-slate-500">Set the go-live date first.</p>
        ) : (
          <p className="text-sm text-slate-600">
            You have <b>{vSetup.Wallets.Mine}</b> wallet(s)
            {vSetup.PartnerName && (
              <>
                , {vSetup.PartnerName} has <b>{vSetup.Wallets.Partner}</b>
              </>
            )}
            . Enter the real balance of every bank account, e-wallet, cash and credit card on {vSetup.GoLive}.{' '}
            <Link to="/wallets" className="font-semibold text-accent hover:underline">
              Open Wallets →
            </Link>
          </p>
        )}
      </Step>

      <Step nNo={3} sTitle="Summary of the 3 periods before go-live" bDone={bHistoryDone}>
        {!vSetup.GoLive ? (
          <p className="text-sm text-slate-500">Set the go-live date first.</p>
        ) : (
          <HistoryForm
            key={`${vSetup.GoLive}-${nLocal}`}
            aHistory={vSetup.History}
            onSaved={(vData) => {
              setSetup(vData)
              setLocal((n) => n + 1)
            }}
          />
        )}
      </Step>

      <Step nNo={4} sTitle="Installments already running" bDone={vSetup.Installments?.Mine > 0}>
        {!vSetup.GoLive ? (
          <p className="text-sm text-slate-500">Set the go-live date first.</p>
        ) : (
          <p className="text-sm text-slate-600">
            You have <b>{vSetup.Installments?.Mine ?? 0}</b> installment(s). Add every PayLater / loan / card installment
            that is still running, with its original first due month; bills before go-live are marked as paid
            automatically.{' '}
            <Link to="/installments" className="font-semibold text-accent hover:underline">
              Open Installments →
            </Link>
          </p>
        )}
      </Step>

      <Step nNo={5} sTitle="Savings goals already running (optional)" bDone={vSetup.Goals?.Mine > 0}>
        <p className="text-sm text-slate-600">
          You have <b>{vSetup.Goals?.Mine ?? 0}</b> goal(s) (personal + joint). When creating a goal before Finish Setup, fill
          “Balance already saved before go-live”; it is recorded as history and does not reduce any wallet.{' '}
          <Link to="/savings" className="font-semibold text-accent hover:underline">
            Open Savings Goals →
          </Link>
        </p>
      </Step>

      <Step nNo={6} sTitle="Finish Setup" bDone={vSetup.SetupDone}>
        <FinishSetup vSetup={vSetup} onDone={(vData) => (setSetup(vData), setLocal((n) => n + 1))} />
      </Step>
    </div>
  )
}
