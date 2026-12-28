// Pratinjau email pengingat hari ini + kirim email uji ke diri sendiri
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import { useToast } from '../../shared/Toast.jsx'
import { lazy, t } from '../../i18n/index.js'
import { useReloadOnLang } from '../../shared/events.js'

const vKIND = lazy(() => ({
  BILL: t('bill2'), CARD: t('creditCard'), RECUR: t('recurring'), CLOSE: t('periodClosing'), TERM: t('notifKindTerm'),
  AGENDA: t('notifKindAgenda'), SETOR: t('notifKindSetor'), CAP: t('notifKindCap'), PARTNER: t('notifKindPartner'),
  REMIND: t('notifKindRemind'), STORAGE: t('notifKindStorage'), SECURITY: t('notifKindSecurity'),
}))

export default function ReminderPreview({ nVersion }) {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [bBusy, setBusy] = useState(false)
  useReloadOnLang(() => apiFetch('/notify/preview').then(setData).catch(() => {}))
  useEffect(() => {
    apiFetch('/notify/preview').then(setData).catch(() => setData(null))
  }, [nVersion])
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>

  async function sendTest() {
    setBusy(true)
    try {
      const d = await apiFetch('/notify/test', { sMethod: 'POST' })
      toast.success(t('testEmailSentToSentto', { sentTo: d.SentTo }))
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const aNew = vData.Items.filter((x) => !x.Sent)
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">
        {t('theReminderEmailIsSentAutomatically')}{' '}
        {!vData.EmailOn && <b className="text-warning">{t('yourReminderEmailsAreTurnedOff')}</b>}
      </p>
      {vData.Items.length === 0 ? (
        <p className="rounded-lg bg-sunken p-3 text-muted">{t('nothingToRemindOn')} {fmtDate(vData.Today)}.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {vData.Items.map((x, i) => (
            <li key={i} className="space-y-1 px-3 py-2.5">
              {/* baris 1: jenis + status; baris 2: isi selebar kartu (di HP tidak terjepit) */}
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{vKIND[x.Kind]}</span>
                <span className={`text-xs ${x.Sent ? 'text-faint' : 'font-semibold text-link'}`}>{x.Sent ? t('alreadyEmailed') : t('inNextEmail')}</span>
              </span>
              <Link to={x.Path || '/overview'} className="block text-body hover:text-link">
                <b className="font-semibold">{x.Title}</b> · {x.Text}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={sendTest}
          disabled={bBusy || vData.Items.length === 0}
          className="btn btn-outline btn-sm"
        >
          {bBusy ? t('sending') : t('sendMeATestEmail')}
        </button>
        <span className="text-xs text-muted">
          {aNew.length} {t('newItemSForTheNext')}
        </span>
      </div>
    </div>
  )
}
