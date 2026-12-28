// =========================
// STORAGE: pemakaian database (real-time) + bersih-bersih manual
// < 75% Healthy (hijau) · ≥ 75% Getting full (oranye) · ≥ 90% Almost full (merah)
// Bersih-bersih hanya menghapus log, tidak pernah data keuangan.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { fmtBytes } from '../../shared/bytes.js'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'
import { useReloadOnLang } from '../../shared/events.js'
import { Note } from '../../shared/Explain.jsx'

const vLEVEL = {
  green: { sBar: 'bg-success', sText: 'text-success', sBg: 'bg-success-soft' },
  orange: { sBar: 'bg-warning', sText: 'text-warning', sBg: 'bg-warning-soft' },
  red: { sBar: 'bg-danger', sText: 'text-danger', sBg: 'bg-danger-soft' },
}

function CleanupRow({ o, onDone }) {
  const toast = useToast()
  const [bAsk, setAsk] = useState(false)
  const [bBusy, setBusy] = useState(false)
  async function run() {
    setBusy(true)
    try {
      const d = await apiFetch('/settings/storage/cleanup', { sMethod: 'POST', vBody: { option: o.Key } })
      toast.success(t('deletedRecordSRemovedNowV2', { deleted: d.Deleted, v2: fmtBytes(d.UsedAfter) }))
      onDone()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
      setAsk(false)
    }
  }
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-body">{o.Title}</p>
          <p className="text-xs text-muted">
            {o.Count} {t('recordSAbout')} {fmtBytes(o.Bytes)}
          </p>
        </div>
        {o.Count === 0 ? (
          <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">{t('alreadyClean')}</span>
        ) : (
          <button type="button" onClick={() => setAsk(true)} className="btn btn-sm shrink-0">
            {t('cleanUp')}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">
        <span className="font-semibold">{t('ifYouRunThis')} </span>
        {o.Effect}
      </p>
      {bAsk && (
        <Sheet sTitle={t('cleanUp')} onClose={() => setAsk(false)}>
          <p className="text-sm text-body">
            {t('remove')} {o.Count} {t('recordSPermanentlyThisCannotBe')}
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setAsk(false)} className="btn">
              {t('cancel')}
            </button>
            <button type="button" disabled={bBusy} onClick={run} className="btn btn-danger">
              {bBusy ? t('removing') : t('yesRemove')}
            </button>
          </div>
        </Sheet>
      )}
    </li>
  )
}

export default function StorageCard() {
  const [v, setV] = useState(null)
  const [sErr, setErr] = useState('')
  const load = () =>
    apiFetch('/settings/storage')
      .then(setV)
      .catch((e) => setErr(e.message))
  useReloadOnLang(() => load())
  useEffect(() => {
    load()
  }, [])
  if (sErr) return <p className="text-sm text-danger">{sErr}</p>
  if (!v) return <p className="text-sm text-muted">{t('readingDatabaseSize')}</p>
  const s = vLEVEL[v.Level] || vLEVEL.green
  const nBar = Math.min(100, Math.max(Number(v.Pct), 0.5))

  return (
    <div className="space-y-4 text-sm">
      <div className={`rounded-xl p-3 ${s.sBg}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className={`text-base font-bold ${s.sText}`}>{v.Label}</p>
          <p className="text-body">
            <b>{fmtBytes(v.UsedBytes)}</b> {t('of')} {fmtBytes(v.LimitBytes)} ·{' '}
            <b className={s.sText}>{Number(v.Pct).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%</b>
          </p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel">
          <div className={`h-full ${s.sBar}`} style={{ width: `${nBar}%` }} />
        </div>
        <p className="mt-1 text-xs text-muted">
          {v.OtherDatabases?.length ? (
            <>
              {t('thisApp')}{v.Database}) {fmtBytes(v.DatabaseBytes)} {t('otherDatabaseSOnTheSame')}{' '}
              {v.OtherDatabases.map((x) => `${x.Name} ${fmtBytes(x.Bytes)}`).join(', ')}{t('the512MbLimitIsShared')}
            </>
          ) : (
            <>{t('database2')} {v.Database} {t('theOnlyOneOnThisAtlas')}</>
          )}
        </p>
        <p className="mt-1 text-xs text-muted">
          {v.GrowthPerMonth == null
            ? t('growthPerMonthAppearsAfter7')
            : t('v1V2PerMonth', { v1: v.GrowthPerMonth >= 0 ? '+' : '−', v2: fmtBytes(Math.abs(v.GrowthPerMonth)) })}
        </p>
        <p className="mt-1 text-[11px] text-muted">
          {t('below75Healthy75OrMore')}
          {v.AlertSent && t('emailAlreadySentAtAlertsent', { alertSent: v.AlertSent })}
        </p>
      </div>

      <div>
        <p className="font-semibold text-body">{t('largestDataIn')} {v.Database}</p>
        <Note className="text-xs text-muted">{t('sizeIncludesTheSearchIndexesSo')}</Note>
        <ul className="mt-1 divide-y divide-line">
          {v.Top.map((x) => (
            <li key={x.Name} className="flex justify-between gap-2 py-1.5">
              <span className="text-body">{x.Name}</span>
              <span className="shrink-0 tabular-nums text-muted">
                {fmtBytes(x.Bytes)} <span className="text-xs text-faint">· {x.Docs.toLocaleString('id-ID')} {t('rows')}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="font-semibold text-body">{t('cleanUpLogsOnly')}</p>
        <p className="text-xs text-muted">
          {t('onlyLogsAreRemovedTransactionsBalances')} {v.AutoClean}
        </p>
        <ul className="divide-y divide-line">
          {v.Cleanup.map((o) => (
            <CleanupRow key={o.Key} o={o} onDone={load} />
          ))}
        </ul>
      </div>
    </div>
  )
}
