// =========================
// KARTU STANDAR halaman Login / Forgot / Change Password
// Laptop: panel merek di kiri + form di kanan · HP: logo di atas form
// =========================
import { sSERVICE_LABEL } from './brand.js'
import Logo, { sTAGLINE } from './Logo.jsx'
import Icon from './Icon.jsx'

const aPOINTS = [
  ['target', 'Know what is safe to spend today'],
  ['card', 'Installments and bills, paid on time'],
  ['transfer', 'Two people, one picture of your money'],
]

export default function AuthCard({ sSubtitle, children }) {
  return (
    <div className="flex min-h-full bg-page">
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden bg-nav p-10 lg:flex">
        <Logo sTone="light" />
        <div>
          <p className="text-3xl leading-tight font-bold tracking-tight text-white">{sTAGLINE}</p>
          <ul className="mt-6 space-y-3">
            {aPOINTS.map(([sIcon, s]) => (
              <li key={s} className="flex items-center gap-3 text-sm text-nav-ink">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 text-white">
                  <Icon sName={sIcon} className="h-4 w-4" />
                </span>
                {s}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-nav-muted">{sSERVICE_LABEL}</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />
      </aside>
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex justify-center lg:hidden">
            <Logo bTagline />
          </div>
          <div className="card p-6 sm:p-7">
            <h1 className="text-xl font-bold tracking-tight text-heading">{sSubtitle || 'myfinaa'}</h1>
            <div className="mt-5">{children}</div>
          </div>
          <p className="mt-6 text-center text-[11px] text-faint lg:hidden">{sSERVICE_LABEL}</p>
        </div>
      </main>
    </div>
  )
}

export function Notice({ sType = 'error', children }) {
  if (!children) return null
  const sCls = {
    error: 'bg-danger-soft text-danger',
    warn: 'bg-warning-soft text-warning',
    ok: 'bg-success-soft text-success',
  }[sType]
  return <p className={`rounded-lg p-3 text-sm ${sCls}`}>{children}</p>
}

export function PrimaryButton({ bBusy, children, ...vProps }) {
  return (
    <button type="submit" {...vProps} disabled={bBusy || vProps.disabled} className="btn btn-primary h-11 w-full">
      {bBusy ? 'Please wait…' : children}
    </button>
  )
}
