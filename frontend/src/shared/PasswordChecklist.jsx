// Popup validasi password real-time (BRD 5.4)
import { passwordChecks } from './passwordPolicy.js'

export default function PasswordChecklist({ sPassword }) {
  if (!sPassword) return null
  return (
    <ul className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
      {passwordChecks(sPassword).map((vCheck) => (
        <li key={vCheck.sLabel} className={vCheck.bOk ? 'text-success' : 'text-danger'}>
          {vCheck.bOk ? '✓' : '✗'} {vCheck.sLabel}
        </li>
      ))}
    </ul>
  )
}
