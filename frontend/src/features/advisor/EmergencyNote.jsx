// Peringatan Emergency Fund (Formula J): hanya informasi, Safe Limit tidak diubah
import { Link } from 'react-router-dom'
import { t } from '../../i18n/index.js'

export default function EmergencyNote({ vEF }) {
  if (!vEF || vEF.Status === 'NO_DATA') return null
  if (vEF.Status === 'OK')
    return (
      <p className="rounded-xl bg-success-soft p-3 text-sm text-success">
        {t('emergencyFundCovers')} <b>{vEF.Months} {t('months')}</b> {t('ofSpendingInstallmentsTarget')} {vEF.TargetMonths || 6}{' '}
        {t('months2')}
      </p>
    )
  return (
    <div className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
      <p className="font-semibold">{t('warningEmergencyFundBelow')} {vEF.TargetMonths || 6} {t('months')}</p>
      <p className="mt-1 text-body">{vEF.Reason}</p>
      <p className="mt-1 text-xs text-muted">
        {t('thisIsOnlyAWarningThe')} <Link to="/savings" className="text-link underline">{t('savingsGoals')}</Link>
      </p>
    </div>
  )
}
