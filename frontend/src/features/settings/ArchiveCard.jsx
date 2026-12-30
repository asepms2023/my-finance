// =========================
// FREE UP SPACE (ARCHIVE OLD DATA)
// 1) pilih simpan 1/2/3 tahun → pratinjau  2) download ZIP  3) centang + password + kalimat konfirmasi → arsipkan
// Hanya database yang sedang dipakai aplikasi ini (Dev = DVMYFIN, Prod = DBMYFIN). Tidak bisa dibatalkan.
// =========================
import { useEffect, useState } from 'react'
import { apiDownload, apiFetch } from '../../shared/api.service.js'
import { fmtBytes } from '../../shared/bytes.js'
import { useToast } from '../../shared/Toast.jsx'
import { sLOCALE, t, pl } from '../../i18n/index.js'
import { useReloadOnLang } from '../../shared/events.js'

const sINPUT = 'input input-sm mt-1 block w-full'

export default function ArchiveCard({ bLocked = false }) {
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
  useReloadOnLang(() => load())
  useEffect(() => {
    load(nKeep)
  }, [nKeep])

  async function download() {
    setBusy(true)
    try {
      const sName = await apiDownload(`/archive/export?keep=${nKeep}`, 'myfinaa_archive.zip')
      toast.success(t('downloadedName', { name: sName }))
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
      toast.success(t('oldDataArchived'))
      await load()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">
        {t('movesOldPeriodsOutOfThe')}
      </p>
      <div className="rounded-lg bg-sunken p-3 text-xs text-muted">
        <p className="font-semibold text-body">{t('whatHappens')}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>
            <b>{t('removed')}</b> {t('archivedPeriodsOnlyIncomeExpenseTransfers')}
          </li>
          <li>
            <b>{t('kept')}</b>{t('walletsCategoriesGoalsUnfinishedInstallmentsRecurring')}
          </li>
          <li>
            <b>{t('notChanged')}</b>{t('todaySWalletBalancesGoalBalances')}
          </li>
          <li>{t('theGoLiveDateMovesTo')}</li>
        </ul>
      </div>

      <label className="block">
        <span className="font-medium text-body">{t('keepTheLast')}</span>
        <select value={nKeep} onChange={(e) => (setKeep(Number(e.target.value)), setDone(null))} className={`${sINPUT} sm:w-48`}>
          <option value={1}>{t('n1Year')}</option>
          <option value={2}>{t('n2Years')}</option>
          <option value={3}>{t('n3Years')}</option>
        </select>
        <span className="mt-1 block text-xs text-muted">{t('everythingOlderThanTheYearsYou')}</span>
      </label>

      {sErr && <p className="text-danger">{sErr}</p>}
      {!v && !sErr && <p className="text-muted">{t('checkingOldData')}</p>}
      {v && (
        <div className="space-y-3">
          <p className="text-xs">
            {t('database')}{' '}
            <span className={`rounded px-1.5 py-0.5 font-semibold ${v.IsProduction ? 'bg-danger-soft text-danger' : 'bg-sunken text-body'}`}>
              {v.Database} · {v.IsProduction ? t('productionRealData') : 'development'}
            </span>
          </p>
          {v.Blocked ? (
            <p className="rounded-lg bg-sunken p-3 text-muted">{v.Blocked}</p>
          ) : (
            <>
              <div className="rounded-lg border border-line p-3">
                <p>
                  {t('archive')} <b>{v.Range}</b> ({v.Periods.length} {t('period2')}{pl(v.Periods.length)}{t('freesAbout')}{' '}
                  <b>{fmtBytes(v.ApproxBytes)}</b>.
                </p>
                <ul className="mt-1 grid grid-cols-1 gap-x-4 text-xs text-muted sm:grid-cols-2">
                  {v.Counts.map((x) => (
                    <li key={x.Name} className="flex justify-between">
                      <span>{x.Name}</span>
                      <span className="tabular-nums">{x.Count.toLocaleString('id-ID')}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="font-semibold text-body">{t('step1DownloadTheZip')}</p>
                <p className="text-xs text-muted">
                  {t('saveItToGoogleDriveOr')}
                </p>
                <button type="button" disabled={bLocked || bBusy} onClick={download} className="mt-2 btn btn-outline btn-sm">
                  {bBusy ? t('preparing') : t('downloadZip')}
                </button>
                {v.Ticket && (
                  <p className="mt-1 text-xs text-success">
                    {t('zipDownloaded')} {new Date(v.Ticket.At).toLocaleString(sLOCALE)} {t('by')} {v.Ticket.By}{t('validFor24Hours')}
                  </p>
                )}
              </div>

              <div className={v.Ticket ? '' : 'pointer-events-none opacity-40'}>
                <p className="font-semibold text-body">{t('step2Archive')}</p>
                <label className="mt-1 flex items-start gap-2">
                  <input type="checkbox" checked={bSaved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5" />
                  <span>{t('iHaveSavedTheZipSomewhere')}</span>
                </label>
                <label className="mt-2 block">
                  <span className="text-body">{t('yourPassword')}</span>
                  <input type="password" value={sPass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" className={`${sINPUT} sm:w-72`} />
                </label>
                <label className="mt-2 block">
                  <span className="text-body">
                    {t('type')} <code className="rounded bg-sunken px-1 font-semibold">{v.Phrase}</code> {t('toConfirm2')}
                  </span>
                  <input value={sPhrase} onChange={(e) => setPhrase(e.target.value)} maxLength={60} autoComplete="off" className={`${sINPUT} sm:w-72`} />
                </label>
                <button
                  type="button"
                  disabled={bLocked || bBusy || !v.Ticket || !bSaved || !sPass || sPhrase.trim() !== v.Phrase}
                  onClick={run}
                  className="mt-3 btn btn-danger"
                >
                  {bBusy ? t('archiving') : t('archiveNowCannotBeUndone')}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {vDone && (
        <div className="rounded-lg bg-success-soft p-3 text-body">
          <p className="font-semibold text-success">{t('archived')} {vDone.Range}</p>
          <p className="text-xs">
            {vDone.Removed.toLocaleString('id-ID')} {t('recordsRemovedStorageNow')} {fmtBytes(vDone.UsedBytes)} ({vDone.Pct}{t('goLiveIsNow')} {vDone.NewGoLive} {t('emailSentTo')} {vDone.Emailed.join(', ') || t('nobodyEmailFailed')}.
          </p>
          {vDone.Repairs.length > 0 && (
            <p className="mt-1 text-xs text-warning">
              {t('openingBalanceAdjustedToKeepToday')} {vDone.Repairs.map((r) => `${r.Wallet} ${r.Adjusted}`).join(', ')}.
            </p>
          )}
          {vDone.Warnings.length > 0 && <p className="mt-1 text-xs text-danger">{t('pleaseCheck')} {vDone.Warnings.join('; ')}</p>}
        </div>
      )}
    </div>
  )
}
