// =========================
// MYFFAFIN010 - PENGATURAN APLIKASI: umum (berdua), milik saya, go-live
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import { useToast } from '../../shared/Toast.jsx'
import CategoryManager from './CategoryManager.jsx'
import ExportExcel from './ExportExcel.jsx'
import StorageCard from './StorageCard.jsx'
import ArchiveCard from './ArchiveCard.jsx'
import InitialSetup from './InitialSetup.jsx'
import ReminderPreview from './ReminderPreview.jsx'

const aDAY_CHOICES = [7, 5, 3, 2, 1, 0]

function SaveBar({ bBusy }) {
  return (
    <div className="mt-4">
      <button
        type="submit"
        disabled={bBusy}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {bBusy ? 'Saving…' : 'Save'}
      </button>
    </div>
  )
}

function useSaver(onSaved, sSuccess) {
  const toast = useToast()
  const [bBusy, setBusy] = useState(false)
  async function save(sPath, vBody) {
    setBusy(true)
    try {
      const vData = await apiFetch(sPath, { sMethod: 'PUT', vBody })
      toast.success(sSuccess)
      onSaved(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }
  return { bBusy, save }
}

function GlobalForm({ vGlobal, onSaved }) {
  const [nStartDay, setStartDay] = useState(vGlobal.StartDay)
  const [nBuffer, setBuffer] = useState(vGlobal.BufferPct)
  const [bPenalty, setPenalty] = useState(vGlobal.Penalty)
  const [aDays, setDays] = useState(vGlobal.NotifDays)
  const [nAutoClose, setAutoClose] = useState(vGlobal.AutoCloseDays || 3)
  const [nEF, setEF] = useState(vGlobal.EFMonths || 6)
  const [bUseHist, setUseHist] = useState(vGlobal.UseHistory !== false)
  const vSaver = useSaver(onSaved, 'Shared settings saved')

  const toggleDay = (n) => setDays((a) => (a.includes(n) ? a.filter((x) => x !== n) : [...a, n]))

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        vSaver.save('/settings/global', {
          startDay: Number(nStartDay),
          bufferPct: Number(nBuffer),
          penalty: bPenalty,
          notifDays: aDays,
          autoCloseDays: nAutoClose,
          efMonths: Number(nEF),
          useHistory: bUseHist,
        })
      }}
      noValidate
      className="space-y-4"
    >
      <FormField
        sLabel="Period start day"
        type="number"
        min={1}
        max={28}
        value={nStartDay}
        onChange={(e) => setStartDay(e.target.value)}
        sHint="Shared by both of you. Changing it recalculates the END of the current period and all later periods; past periods are not changed. Data is moved to the correct period automatically."
        required
      />
      <FormField
        sLabel="Adjustment buffer (%)"
        type="number"
        min={0}
        max={50}
        value={nBuffer}
        onChange={(e) => setBuffer(e.target.value)}
        sHint="Extra reserve for bills whose amount varies (ADJUSTMENT)."
        required
      />
      <label className="block text-sm">
        <span className="font-medium text-slate-700">Emergency fund target</span>
        <select
          value={nEF}
          onChange={(e) => setEF(e.target.value)}
          className="mt-1 block w-full max-w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          {[3, 6, 9, 12].map((n) => (
            <option key={n} value={n}>
              {n} months of everyday spending + installments
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-slate-500">
          Used by Overview, PayLater Advisor and the goal split. 6 months suits a salary that changes month to month.
        </span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={bPenalty} onChange={(e) => setPenalty(e.target.checked)} className="h-4 w-4" />
        Carry last period&apos;s overspending into this period (lowers the spending limit until it is made up)
      </label>
      <div>
        <span className="text-sm font-medium text-slate-700">Due-date email reminders (days before)</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {aDAY_CHOICES.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => toggleDay(n)}
              className={`rounded-full border px-3 py-1 text-sm ${
                aDays.includes(n) ? 'border-accent bg-accent text-white' : 'border-slate-300 text-slate-600'
              }`}
            >
              {n === 0 ? 'Due day' : `H-${n}`}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Each bill is emailed once per chosen day (choose only H-3 = one email per bill). All reminders of a day come in one
          email at 07:00.
        </p>
      </div>
      <div>
        <span className="text-sm font-medium text-slate-700">Close the period automatically</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {[3, 7].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setAutoClose(n)}
              className={`rounded-full border px-3 py-1 text-sm ${
                nAutoClose === n ? 'border-accent bg-accent text-white' : 'border-slate-300 text-slate-600'
              }`}
            >
              {n} days after it ends
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          If nobody closes a period, it is closed on day {nAutoClose + 1} after it ends (e.g. a period ending on 23 Dec closes on{' '}
          {23 + nAutoClose + 1} Dec at 07:00). You can reopen it with one click to correct.
        </p>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={bUseHist} onChange={(e) => setUseHist(e.target.checked)} className="mt-0.5 h-4 w-4" />
        <span>
          Use the pre-go-live summary in averages
          <span className="block text-xs text-slate-500">
            Off: averages (PayLater Advisor, Smart Savings, emergency fund) use only periods recorded in the app: 1 period,
            then 2, then the last 3. Turn off if the summary was only a rough guess.
          </span>
        </span>
      </label>
      <SaveBar {...vSaver} />
    </form>
  )
}

function MeForm({ vMe, onSaved }) {
  const [nPayDay, setPayDay] = useState(vMe.PayDay)
  const [bNotif, setNotif] = useState(vMe.NotifEmail)
  const vSaver = useSaver(onSaved, 'Your preferences saved')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        vSaver.save('/settings/me', { payDay: Number(nPayDay), notifEmail: bNotif })
      }}
      noValidate
      className="space-y-4"
    >
      <FormField
        sLabel="Latest payday (1-31)"
        type="number"
        min={1}
        max={31}
        value={nPayDay}
        onChange={(e) => setPayDay(e.target.value)}
        sHint="Use the LATEST date your salary can arrive (e.g. 28 if it is paid on the 26th-28th)."
        required
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={bNotif} onChange={(e) => setNotif(e.target.checked)} className="h-4 w-4" />
        Send me due-date reminder emails
      </label>
      <SaveBar {...vSaver} />
    </form>
  )
}

function GoLiveForm({ vGlobal, aOptions, onSaved }) {
  const [sCode, setCode] = useState(aOptions.find((v) => v.Start === vGlobal.GoLive)?.Code ?? '')
  const vSaver = useSaver(onSaved, 'Go-live date saved')

  if (vGlobal.SetupDone) {
    return <p className="text-sm text-slate-600">Go-live date: <b>{vGlobal.GoLive}</b> (Initial Setup finished).</p>
  }
  const vSel = aOptions.find((v) => v.Code === sCode)
  const fmt = (s) =>
    new Date(`${s}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!sCode) return
        vSaver.save('/settings/go-live', { periodCode: sCode })
      }}
      className="space-y-3"
    >
      <p className="text-sm text-slate-600">
        The first period recorded in full. Daily transactions dated before this are rejected; earlier months are
        entered only as summaries in Initial Setup.
      </p>
      {vGlobal.GoLive && !vSel && (
        <p className="text-sm text-slate-600">
          Current go-live: <b>{fmt(vGlobal.GoLive)}</b>
        </p>
      )}
      <select
        value={sCode}
        onChange={(e) => setCode(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
      >
        <option value="" disabled>Choose go-live date…</option>
        {aOptions.map((v) => (
          <option key={v.Code} value={v.Code}>
            {fmt(v.Start)} — period {v.Label}
            {v.Started ? ' (already started)' : ''}
          </option>
        ))}
      </select>
      {vSel?.Started && (
        <p className="text-xs text-warning">
          This period already started on {fmt(vSel.Start)}: you must record every transaction since that date, and opening
          balances must be the balances on that date.
        </p>
      )}
      <SaveBar {...vSaver} />
    </form>
  )
}

export default function AppSettings({ Section }) {
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [nVersion, setVersion] = useState(0)

  useEffect(() => {
    apiFetch('/settings').then(setData).catch((vErr) => setError(vErr.message))
  }, [])

  const onSaved = (vNew) => {
    setData(vNew)
    setVersion((n) => n + 1)
  }

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading settings…</p>

  return (
    <>
      {/* Initial Setup hanya tampil sebelum selesai; sesudahnya tinggal "Pre-go-live summary" di bagian bawah */}
      {!vData.Global.SetupDone && (
        <Section sTitle="Initial Setup">
          <InitialSetup
            nVersion={nVersion}
            GoLiveForm={
              <GoLiveForm key={`g${nVersion}`} vGlobal={vData.Global} aOptions={vData.GoLiveOptions} onSaved={onSaved} />
            }
          />
        </Section>
      )}
      <Section sTitle="My Preferences">
        <MeForm key={`m${nVersion}`} vMe={vData.Me} onSaved={onSaved} />
      </Section>
      <Section sTitle="Shared Settings (both of you)">
        <GlobalForm key={`s${nVersion}`} vGlobal={vData.Global} onSaved={onSaved} />
      </Section>
      <Section sTitle="Categories">
        <CategoryManager />
      </Section>
      <Section sTitle="Email reminders: today">
        <ReminderPreview nVersion={nVersion} />
      </Section>
      <Section sTitle="Export to Excel">
        <ExportExcel />
      </Section>
      {vData.Global.SetupDone && (
        <Section sTitle="Pre-go-live summary">
          <InitialSetup nVersion={nVersion} GoLiveForm={null} bSummaryOnly bUseHistory={vData.Global.UseHistory} />
        </Section>
      )}
      <Section sTitle="Storage">
        <StorageCard />
      </Section>
      <Section sTitle="Free up space (archive old data)">
        <ArchiveCard />
      </Section>
    </>
  )
}
