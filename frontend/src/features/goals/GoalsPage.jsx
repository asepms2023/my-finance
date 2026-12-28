// =========================
// MYFFAFIN008 - SAVINGS GOALS (personal & joint, Emergency Fund, Formula H)
// Smart Savings Analyzer (opsi target 50/60/80%) menyusul di modul Budgets & Expense Cap.
// =========================
import Sheet from '../../shared/Sheet.jsx'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Notice } from '../../shared/AuthCard.jsx'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { formatRp } from '../../shared/money.js'
import useFocusTarget from '../../shared/useFocusTarget.js'
import GoalCard from './GoalCard.jsx'
import GoalForm from './GoalForm.jsx'
import { t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { fetchFresh, peek } from '../../shared/swr.js'
import { useReloadOnLang } from '../../shared/events.js'
import { InfoIcon, Note } from '../../shared/Explain.jsx'

function Card({ sLabel, nValue, sHint, sCls = 'text-heading' }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">
        {sLabel}
        {sHint && <InfoIcon sTitle={sLabel} aLines={[sHint]} />}
      </p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{formatRp(nValue)}</p>
      {sHint && (
        <Note bIcon className="text-xs text-faint">
          {sHint}
        </Note>
      )}
    </div>
  )
}

export default function GoalsPage() {
  const [bClosed, setClosed] = useSticky('goals.closed', false)
  const [vData, setData] = useState(() => peek(`/goals?includeClosed=${bClosed}`)) // tampil langsung dari data terakhir
  const [sError, setError] = useState('')
  const [bAdding, setAdding] = useState(false)

  const load = useCallback(() => {
    fetchFresh(`/goals?includeClosed=${bClosed}`, setData, (e) => setError(e.message))
  }, [bClosed])
  useEffect(load, [load])
  useReloadOnLang(load)
  useFocusTarget(Boolean(vData))
  const [vParams] = useSearchParams()
  const sFocus = vParams.get('focus')

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>
  const s = vData.Summary
  // Kartu terpisah: personal saya, joint, personal pasangan (hanya lihat)
  const aGroups = [
    ['mine', t('myPersonalGoals'), '', vData.Goals.filter((g) => g.Scope === 'PERSONAL' && g.IsMine)],
    ['joint', t('jointGoals'), '', vData.Goals.filter((g) => g.Scope === 'JOINT')],
  ]
  const aPartner = vData.Goals.filter((g) => g.Scope === 'PERSONAL' && !g.IsMine)
  if (aPartner.length) aGroups.push(['partner', t('partnernameSPersonalGoals', { partnerName: vData.PartnerName }), t('viewOnly'), aPartner])

  return (
    <div className="page">
      {!vData.GoLive && (
        <Notice sType="warn">
          {t('setTheGoLiveDateFirst')}<Link to="/settings" className="underline">{t('initialSetup')}</Link>).
        </Notice>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card sLabel={t('needToSaveMonthMyPart')} nValue={s.MinSavePerMonth} sHint={t('allActiveGoalsWithADeadline')} sCls="text-warning" />
        <Card sLabel={t('savedThisPeriod')} nValue={s.SavedThisPeriod} sHint={t('depositsWithdrawals')} sCls="text-success" />
        <Card sLabel={t('myPersonalGoals')} nValue={s.MyGoals} />
        <Card sLabel={t('jointGoals')} nValue={s.JointGoals} />
      </div>
      <Note className="text-xs text-muted">
        {t('aDepositMovesMoneyIntoThe')}{' '}
        <b>{formatRp(s.MyEmergencyFund)}</b>.
      </Note>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1 text-sm text-muted">
          <input type="checkbox" checked={bClosed} onChange={(e) => setClosed(e.target.checked)} /> {t('showCancelled')}
        </label>
        {vData.GoLive && !bAdding && (
          <button type="button" onClick={() => setAdding(true)} className="ml-auto btn btn-primary btn-sm">
            {t('newGoal2')}
          </button>
        )}
      </div>
      {bAdding && (
        <Sheet sTitle={t('sheetNewGoal')} onClose={() => setAdding(false)} sWidth="sm:max-w-xl" bStatic>
          <GoalForm
            sPartnerName={vData.PartnerName}
            bSetupDone={vData.SetupDone}
            sGoLive={vData.GoLive}
            aWallets={vData.Wallets}
            vEFSuggest={vData.EmergencySuggest}
            onSaved={() => (setAdding(false), load())}
            onCancel={() => setAdding(false)}
          />
        </Sheet>
      )}

      {aGroups.map(([k, sTitle, sSub, aGoals]) => {
        const bHasFocus = aGoals.some((g) => `goal-${g.GoalId}` === sFocus)
        return (
          <Collapsible key={k} sTitle={sTitle} sSub={t('subLengthGoalS', { sub: sSub, length: aGoals.length })} bForceOpen={bHasFocus}>
            <PagedList
              aItems={aGoals}
              sEmpty={t('noGoalsYet')}
              bStartAll={bHasFocus}
              className="space-y-3"
              renderItem={(g) => <GoalCard key={g.GoalId} vGoal={g} vData={vData} onChanged={load} />}
            />
          </Collapsible>
        )
      })}
    </div>
  )
}
