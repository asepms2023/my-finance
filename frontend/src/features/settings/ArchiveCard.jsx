// =========================
// FREE UP SPACE (ARCHIVE OLD DATA)
// 1) pilih simpan 1/2/3 tahun → pratinjau  2) download ZIP  3) centang + password + kalimat konfirmasi → arsipkan
// Hanya database yang sedang dipakai aplikasi ini (Dev = DVMYFIN, Prod = DBMYFIN). Tidak bisa dibatalkan.
// =========================
import { useEffect, useState } from 'react'
import { apiDownload, apiFetch } from '../../shared/api.service.js'
import { fmtBytes } from '../../shared/bytes.js'
import { useToast } from '../../shared/Toast.jsx'

const sINPUT = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'

export default function ArchiveCard() {
  const toast = useToast()
  const [nKeep, setKeep] = useState(1)
  const [v, setV] = useState(null)
  const [sErr, setErr] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [bSaved, setSaved] = useState(false)
  const [sPass, setPass] = useState('')
  const [sPhrase, setPhrase] = useState('')
  const [vDone, setDone] = useState(null)

  const load = (n = nKeep) =>
    apiFetch(`/archive/preview?keep=${n}`)
      .then((d) => (setV(d), setErr('')))
      .catch((e) => setErr(e.message))
  useEffect(() => {
    load(nKeep)
  }, [nKeep])

  async function download() {
    setBusy(true)
    try {
      const sName = await apiDownload(`/archive/export?keep=${nKeep}`, 'myfinaa_archive.zip')
      toast.success(`Downloaded ${sName}`)
      await load()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function run() {
    setBusy(true)
    try {
      const d = await apiFetch('/archive/run', {
        sMethod: 'POST',
        vBody: { keep: nKeep, password: sPass, phrase: sPhrase, saved: bSaved },
      })
      setDone(d)
      setPass('')
      setPhrase('')
      setSaved(false)
      toast.success('Old data archived')
      await load()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">
        Moves old periods out of the app to free up storage. You download them first as a ZIP of Excel files (one per
        period). After archiving, those transactions can no longer be seen in the app, only in the ZIP, and the ZIP cannot
        be imported back. Use it only when Storage is getting full.
      </p>
      <div className="rounded-lg bg-surface p-3 text-xs text-slate-600">
        <p className="font-semibold text-slate-700">What happens</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>
            <b>Removed</b> (archived periods only): income &amp; expense, transfers, installment payments, savings goal
            entries, recurring items, balance checks, split bills, old plans, and installment contracts that were fully
            finished in those periods.
          </li>
          <li>
            <b>Kept</b>: wallets, categories, goals, unfinished installments, recurring templates, period summaries (charts
            and averages), activity log, and everything in the periods you keep.
          </li>
          <li>
            <b>Not changed</b>: today&apos;s wallet balances, goal balances, installment debt and the balance between you two.
            They are checked before and after.
          </li>
          <li>The go-live date moves to the first period you keep. It runs for both of you, and you both get an email.</li>
        </ul>
      </div>

      <label className="block">
        <span className="font-medium text-slate-700">Keep the last</span>
        <select value={nKeep} onChange={(e) => (setKeep(Number(e.target.value)), setDone(null))} className={`${sINPUT} sm:w-48`}>
          <option value={1}>1 year</option>
          <option value={2}>2 years</option>
          <option value={3}>3 years</option>
        </select>
        <span className="mt-1 block text-xs text-slate-500">Everything older than the years you keep is archived.</span>
      </label>

      {sErr && <p className="text-danger">{sErr}</p>}
      {!v && !sErr && <p className="text-slate-500">Checking old data…</p>}
      {v && (
        <div className="space-y-3">
          <p className="text-xs">
            Database:{' '}
            <span className={`rounded px-1.5 py-0.5 font-semibold ${v.IsProduction ? 'bg-red-50 text-danger' : 'bg-slate-100 text-slate-700'}`}>
              {v.Database} · {v.IsProduction ? 'PRODUCTION (real data)' : 'development'}
            </span>
          </p>
          {v.Blocked ? (
            <p className="rounded-lg bg-slate-50 p-3 text-slate-600">{v.Blocked}</p>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 p-3">
                <p>
                  Archive <b>{v.Range}</b> ({v.Periods.length} period{v.Periods.length > 1 ? 's' : ''}). Frees about{' '}
                  <b>{fmtBytes(v.ApproxBytes)}</b>.
                </p>
                <ul className="mt-1 grid grid-cols-1 gap-x-4 text-xs text-slate-600 sm:grid-cols-2">
                  {v.Counts.map((x) => (
                    <li key={x.Name} className="flex justify-between">
                      <span>{x.Name}</span>
                      <span className="tabular-nums">{x.Count.toLocaleString('id-ID')}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="font-semibold text-slate-700">Step 1 · Download the ZIP</p>
                <p className="text-xs text-slate-500">
                  Save it to Google Drive (or another cloud folder) so you can open it from any device. It cannot be
                  downloaded again after archiving.
                </p>
                <button type="button" disabled={bBusy} onClick={download} className="mt-2 rounded-lg border border-accent px-3 py-1.5 text-accent hover:bg-blue-50 disabled:opacity-50">
                  {bBusy ? 'Preparing…' : 'Download ZIP'}
                </button>
                {v.Ticket && (
                  <p className="mt-1 text-xs text-success">
                    ✓ ZIP downloaded {new Date(v.Ticket.At).toLocaleString('en-GB')} by {v.Ticket.By}. Valid for 24 hours.
                  </p>
                )}
              </div>

              <div className={v.Ticket ? '' : 'pointer-events-none opacity-40'}>
                <p className="font-semibold text-slate-700">Step 2 · Archive</p>
                <label className="mt-1 flex items-start gap-2">
                  <input type="checkbox" checked={bSaved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5" />
                  <span>I have saved the ZIP somewhere safe and opened it to check.</span>
                </label>
                <label className="mt-2 block">
                  <span className="text-slate-700">Your password</span>
                  <input type="password" value={sPass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" className={`${sINPUT} sm:w-72`} />
                </label>
                <label className="mt-2 block">
                  <span className="text-slate-700">
                    Type <code className="rounded bg-slate-100 px-1 font-semibold">{v.Phrase}</code> to confirm
                  </span>
                  <input value={sPhrase} onChange={(e) => setPhrase(e.target.value)} maxLength={60} autoComplete="off" className={`${sINPUT} sm:w-72`} />
                </label>
                <button
                  type="button"
                  disabled={bBusy || !v.Ticket || !bSaved || !sPass || sPhrase.trim() !== v.Phrase}
                  onClick={run}
                  className="mt-3 rounded-lg bg-danger px-4 py-2 font-semibold text-white disabled:opacity-40"
                >
                  {bBusy ? 'Archiving…' : 'Archive now (cannot be undone)'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {vDone && (
        <div className="rounded-lg bg-emerald-50 p-3 text-slate-700">
          <p className="font-semibold text-success">Archived {vDone.Range}</p>
          <p className="text-xs">
            {vDone.Removed.toLocaleString('id-ID')} records removed · storage now {fmtBytes(vDone.UsedBytes)} ({vDone.Pct}%) ·
            go-live is now {vDone.NewGoLive} · email sent to {vDone.Emailed.join(', ') || 'nobody (email failed)'}.
          </p>
          {vDone.Repairs.length > 0 && (
            <p className="mt-1 text-xs text-warning">
              Opening balance adjusted to keep today&apos;s balance: {vDone.Repairs.map((r) => `${r.Wallet} ${r.Adjusted}`).join(', ')}.
            </p>
          )}
          {vDone.Warnings.length > 0 && <p className="mt-1 text-xs text-danger">Please check: {vDone.Warnings.join('; ')}</p>}
        </div>
      )}
    </div>
  )
}
