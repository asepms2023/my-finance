// =========================
// TAMPILAN MODE DEMO: kartu akun di halaman login, pita di atas aplikasi, label fitur yang dikunci
// =========================
import { t } from '../i18n/index.js'
import { initials } from './initials.js'

const aAVATAR = ['bg-[#2450d0]', 'bg-[#db2777]']

export function DemoAccounts({ aAccounts, sBusy, onPick }) {
  return (
    <div className="space-y-2 rounded-xl border border-success/30 bg-success-soft p-3">
      <span className="inline-block rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-success">
        {t('demoMode')}
      </span>
      <p className="text-sm font-bold text-heading">{t('demoTryTitle')}</p>
      <p className="text-xs text-muted">{t('demoTryDesc')}</p>
      {aAccounts.map((v, i) => (
        <button
          key={v.Username}
          type="button"
          disabled={Boolean(sBusy)}
          onClick={() => onPick(v)}
          className="flex w-full items-center gap-3 rounded-xl border border-success/30 bg-panel p-2.5 text-left hover:border-success disabled:opacity-60"
        >
          <span className={`grid h-9 w-9 flex-none place-items-center rounded-full text-sm font-bold text-white ${aAVATAR[i % 2]}`}>
            {initials(v.Name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-ink">{v.Name}</span>
            <span className="block text-xs text-muted">{v.Username} · {v.Password}</span>
          </span>
          <span className="flex-none text-xs font-bold whitespace-nowrap text-success">
            {sBusy === v.Username ? '…' : `${t('demoSignIn')} →`}
          </span>
        </button>
      ))}
      <ul className="space-y-0.5 rounded-lg bg-panel p-2.5 text-[11px] text-muted">
        <li className="font-semibold text-ink">{t('demoGoodToKnow')}</li>
        <li>• {t('demoNoteShared')}</li>
        <li>• {t('demoNoteReset')}</li>
        <li>• {t('demoNoteReal')}</li>
      </ul>
    </div>
  )
}

export function DemoBanner() {
  return (
    <div className="bg-warning-soft px-4 py-1.5 text-center text-xs font-semibold text-warning" role="note">
      ⓘ {t('demoBanner')}
    </div>
  )
}

// Label 🔒 Demo + satu kalimat alasan (fitur tetap terlihat, tapi tidak bisa dipakai di demo)
export function DemoLocked({ sText }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-sunken p-3 text-sm text-muted">
      <span className="flex-none rounded-full bg-line px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-ink">
        🔒 {t('demoLocked')}
      </span>
      <span>{sText}</span>
    </div>
  )
}
