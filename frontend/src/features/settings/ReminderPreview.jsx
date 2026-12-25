// Pratinjau email pengingat hari ini + kirim email uji ke diri sendiri
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import { useToast } from '../../shared/Toast.jsx'

const vKIND = { BILL: 'Bill', CARD: 'Credit card', RECUR: 'Recurring', CLOSE: 'Period Closing' }

export default function ReminderPreview({ nVersion }) {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [bBusy, setBusy] = useState(false)
  useEffect(() => {
    apiFetch('/notify/preview').then(setData).catch(() => setData(null))
  }, [nVersion])
  if (!vData) return <p className="text-sm text-muted">Loading…</p>

  async function sendTest() {
    setBusy(true)
    try {
      const d = await apiFetch('/notify/test', { sMethod: 'POST' })
      toast.success(`Test email sent to ${d.SentTo}`)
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
        The reminder email is sent automatically every day at 07:00 (WIB), only when there is something new.{' '}
        {!vData.EmailOn && <b className="text-warning">Your reminder emails are turned off (My Preferences).</b>}
      </p>
      {vData.Items.length === 0 ? (
        <p className="rounded-lg bg-sunken p-3 text-muted">Nothing to remind on {fmtDate(vData.Today)}.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {vData.Items.map((x, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{vKIND[x.Kind]}</span>
              <Link to={x.Path} className="flex-1 text-body hover:text-link">
                {x.Text}
              </Link>
              <span className={`text-xs ${x.Sent ? 'text-faint' : 'font-semibold text-link'}`}>{x.Sent ? 'already emailed' : 'in next email'}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={sendTest}
          disabled={bBusy || vData.Items.length === 0}
          className="rounded-lg border border-accent px-3 py-1.5 font-semibold text-link disabled:border-line-strong disabled:text-faint"
        >
          {bBusy ? 'Sending…' : '✉ Send me a test email'}
        </button>
        <span className="text-xs text-muted">
          {aNew.length} new item(s) for the next email. A test email does not count as sent.
        </span>
      </div>
    </div>
  )
}
