// Rincian "uang saya sekarang" langkah demi langkah, agar angka di Wallets, Advisor & Budgets mudah dipahami
import { Link } from 'react-router-dom'
import { formatRp } from '../../shared/money.js'
import { t } from '../../i18n/index.js'
import { InfoIcon, Note } from '../../shared/Explain.jsx'

const fmt = (n) => formatRp(n == null ? n : Math.round(Number(n)))

function Row({ sLabel, sHint, nValue, sSign, bTotal }) {
  return (
    <div className={`flex items-baseline gap-3 py-1.5 ${bTotal ? 'border-t border-line font-semibold text-heading' : ''}`}>
      <span className="flex-1">
        {sLabel}
        {/* teks = penjelasan (ikut pengaturan ⓘ); link = navigasi, selalu tampil */}
        {typeof sHint === 'string' && <InfoIcon sTitle={sLabel} aLines={[sHint]} />}
        {sHint && typeof sHint !== 'string' && <span className="block text-xs font-normal text-muted">{sHint}</span>}
        {typeof sHint === 'string' && (
          <Note bIcon className="block text-xs font-normal text-muted">
            {sHint}
          </Note>
        )}
      </span>
      <span className="text-right whitespace-nowrap">
        {sSign}
        {fmt(nValue)}
      </span>
    </div>
  )
}

export default function MoneyNow({ m, nPlanLeft }) {
  if (!m) return null
  return (
    <section className="card p-5 text-sm">
      <h3 className="card-title mb-1">{t('yourMoneyRightNow')}</h3>
      <Row sLabel={t('allYourWallets')} sHint={<Link to="/wallets" className="text-link hover:underline">{t('cashBankEWalletWallets')}</Link>} nValue={m.Wallets} />
      <Row sLabel={t('keptForSavingsGoals')} sHint={t('moneyLabelledForGoals')} nValue={m.Goals} sSign="− " />
      {Number(m.SavingsUntagged) > 0 && (
        <Row sLabel={t('inSavingsWalletsUntagged')} sHint={t('inSavingsWalletsUntaggedHint')} nValue={m.SavingsUntagged} sSign="− " />
      )}
      <Row sLabel={t('freeInYourWallets')} nValue={m.FreeInWallets} bTotal />
      <Row sLabel={t('installmentBillsDueThisPeriod')} sHint={t('notPaidYetIncludingOverdue')} nValue={m.Bills} sSign="− " />
      {m.CardDebt > 0 && <Row sLabel={t('creditCardBills')} nValue={m.CardDebt} sSign="− " />}
      <Row sLabel={t('freeCash')} sHint={t('whatTheWhatIfUsesWhen')} nValue={m.FreeCash} bTotal />
      {m.LaterBills > 0 && (
        <Note sTitle={t('noteLaterBills')} className="mt-2 rounded-lg bg-sunken p-2 text-xs text-muted">
          {t('installmentsInLaterPeriods')} <b>{fmt(m.LaterBills)}</b>{t('notDeductedHereTheyArePaid')}
        </Note>
      )}
      {nPlanLeft != null && (
        <Note sTitle={t('noteVsBudgets')} className="mt-2 rounded-lg bg-sunken p-2 text-xs text-muted">
          {t('differentNumberDifferentQuestionThisPeriod')}{' '}
          <Link to="/budgets" className="text-link hover:underline">
            {t('budgets')}
          </Link>{' '}
          {t('stillHas')} <b>{fmt(nPlanLeft)}</b> {t('leftThatCountsOnlyThisPeriod')}
        </Note>
      )}
    </section>
  )
}
