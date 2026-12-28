// Peringatan Emergency Fund (Formula J): hanya informasi, Safe Limit tidak diubah
import { Link } from 'react-router-dom'
import { sLOCALE, t } from '../../i18n/index.js'
import { formatRp } from '../../shared/money.js'
import { Calc, InfoIcon } from '../../shared/Explain.jsx'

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
      {/* kalimat disusun di sini dari angka (bukan teks server) supaya selalu ikut bahasa yang dipilih */}
      <p className="mt-1 text-body">
        {t('efWarnV1', {
          months: Number(vEF.Months ?? 0).toLocaleString(sLOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
          target: vEF.TargetMonths || 6,
          gap: formatRp(vEF.Gap),
        })}
        <InfoIcon sTitle={t('efTipTitle')}>
          <Calc
            sMeaning={t('efTipMeaning', { target: vEF.TargetMonths || 6 })}
            aRows={[
              { sLabel: t('efMonthly'), nValue: vEF.Monthly, sSub: t('efMonthlySub') },
              { sSign: '×', sLabel: t('efMonths', { n: vEF.TargetMonths || 6 }), nValue: vEF.Target },
              { sSign: '−', sLabel: t('efBalance'), nValue: vEF.Balance, sTo: '/savings' },
            ]}
            vTotal={{ sLabel: t('efShort'), nValue: vEF.Gap, bWarn: true }}
            sNote={t('efCalcNote')}
            aFrom={[{ sLabel: 'Savings Goals', sTo: '/savings' }, { sLabel: t('efEssentialCats'), sTo: '/settings?s=categories' }]}
          />
        </InfoIcon>
      </p>
      <p className="mt-1 text-xs text-muted">
        {t('thisIsOnlyAWarningThe')} <Link to="/savings" className="text-link underline">{t('savingsGoals')}</Link>
      </p>
    </div>
  )
}
