// Peringatan Emergency Fund (Formula J): hanya informasi, Safe Limit tidak diubah
import { Link } from 'react-router-dom'

export default function EmergencyNote({ vEF }) {
  if (!vEF || vEF.Status === 'NO_DATA') return null
  if (vEF.Status === 'OK')
    return (
      <p className="rounded-xl bg-green-50 p-3 text-sm text-success">
        Emergency fund covers <b>{vEF.Months} months</b> of spending + installments (target {vEF.TargetMonths || 6}{' '}
        months). ✓
      </p>
    )
  return (
    <div className="rounded-xl bg-amber-50 p-3 text-sm text-warning">
      <p className="font-semibold">WARNING · Emergency fund below {vEF.TargetMonths || 6} months</p>
      <p className="mt-1 text-slate-700">{vEF.Reason}</p>
      <p className="mt-1 text-xs text-slate-500">
        This is only a warning; the Safe Limit is not changed. <Link to="/savings" className="text-accent underline">Savings Goals</Link>
      </p>
    </div>
  )
}
