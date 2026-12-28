// Form Savings Goal (tambah / ubah)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { sLOCALE, t } from '../../i18n/index.js'
import { useConfirm } from '../../shared/useConfirm.jsx'
import { WhereToPut, confirmNoDouble } from '../../shared/placeGuide.jsx'

const mon = (sCode) => new Date(`${sCode}-01T00:00:00`).toLocaleDateString(sLOCALE, { month: 'short', year: '2-digit' })

// Rincian saran dana darurat: per orang kebutuhan pokok (rata-rata periode tercatat) + cicilan rata-rata 3 periode
function EFParts({ vS, bJoint }) {
  const aP = [vS.PartsMine, bJoint ? vS.PartsPartner : null].filter((v) => v && v.Essential != null)
  if (!aP.length) return null
  const aPer = aP[0].Periods.map((p) => mon(p.Period))
  return (
    <span className="mt-2 block rounded-xl border border-line bg-panel p-3">
      <table className="w-full text-xs">
        <thead className="thead-acc">
          <tr>
            <th />
            <th className="text-right font-medium">{t('efEssential')}</th>
            <th className="text-right font-medium">{t('efInstallments')}</th>
            <th className="text-right font-medium">{t('efPerMonth')}</th>
          </tr>
        </thead>
        <tbody className="text-body">
          {aP.map((v) => (
            <tr key={v.Name}>
              <td className="py-1 pr-2 font-semibold">{v.Name}</td>
              <td className="text-right tabular-nums">{formatRp(v.Essential)}</td>
              <td className="text-right tabular-nums">{formatRp(v.DebtAvg)}</td>
              <td className="text-right font-semibold tabular-nums">{formatRp(v.Monthly)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <span className="mt-2 block">
        {t('efEssentialFrom', { n: aPer.length, periods: aPer.join(', ') })} {t('efCatsCounted')} {vS.Categories.join(', ') || '-'}.
      </span>
      <span className="mt-1 block">
        {t('efDebtFrom')} {aP[0].Debt.map((d) => `${mon(d.Period)} ${formatRp(d.Amount)}`).join(' · ')}
        {bJoint && aP.length > 1 ? ` ${t('efDebtOwn')}` : ''}.
      </span>
      {aP.some((v) => (v.MustPayGoals || []).length) && (
        <span className="mt-1 block">
          {t('efMustPayGoals')}{' '}
          {aP.flatMap((v) => v.MustPayGoals || []).map((g) => `${g.Name} ${formatRp(g.Amount)}/${t('monthShort')}`).join(' · ')}
        </span>
      )}
      <span className="mt-1 block">{t('efSpreadNote')} {t('efSpreadEx')}</span>
      <span className="mt-1 block">{t('efChangeCats')}</span>
    </span>
  )
}

export default function GoalForm({ vGoal, sPartnerName, bSetupDone, sGoLive, aWallets = [], vEFSuggest, onSaved, onCancel }) {
  const toast = useToast()
  const [vF, setF] = useState(() =>
    vGoal
      ? {
          name: vGoal.Name,
          scope: vGoal.Scope,
          target: String(vGoal.Target),
          deadline: vGoal.Deadline || '',
          eventDate: vGoal.EventDate || '',
          mySharePct: String(vGoal.MySharePct ?? 50),
          emergency: vGoal.Emergency,
          note: vGoal.Note || '',
          initialBalance: '',
          repeat: !!vGoal.RepeatMonths,
          mustPay: !!vGoal.MustPay,
          bHasItems: !!vGoal.HasItems,
          repeatMonths: String(vGoal.RepeatMonths || 6),
        }
      : { name: '', scope: 'PERSONAL', target: '', deadline: '', eventDate: '', mySharePct: '50', emergency: false, note: '', initialBalance: '', initialWalletId: '', repeat: false, repeatMonths: '6', mustPay: false },
  )
  const [bBusy, setBusy] = useState(false)
  const [ask, confirmNode] = useConfirm()
  const nRepeat = vF.repeat ? Math.min(12, Math.max(1, Number(vF.repeatMonths) || 1)) : 0
  // Saran target Dana Darurat: N bulan × (belanja rutin + cicilan); goal bersama memakai angka berdua
  const nSuggest = vEFSuggest ? Number(vF.scope === 'JOINT' ? vEFSuggest.TargetKita : vEFSuggest.TargetMine) || 0 : 0
  const nMonthly = vEFSuggest ? Number(vF.scope === 'JOINT' ? vEFSuggest.MonthlyKita : vEFSuggest.MonthlyMine) || 0 : 0
  const toggleEmergency = (e) => {
    const b = e.target.checked
    setF((o) => ({ ...o, emergency: b, target: b && !o.target && nSuggest > 0 ? String(nSuggest) : o.target }))
  }
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? (v.target.type === 'checkbox' ? v.target.checked : v.target.value) : v }))

  async function submit(e) {
    e.preventDefault()
    if (nRepeat) {
      const bGo = await confirmNoDouble(ask, { kind: 'GOAL', name: vF.name, amount: vF.target || '0', excludeId: vGoal?.GoalId })
      if (!bGo) return
    }
    setBusy(true)
    try {
      await apiFetch(vGoal ? `/goals/${vGoal.GoalId}` : '/goals', {
        sMethod: vGoal ? 'PUT' : 'POST',
        vBody: {
          name: vF.name,
          scope: vF.scope,
          target: vF.target || '0',
          deadline: vF.deadline || null,
          eventDate: nRepeat ? null : vF.eventDate || null,
          mySharePct: vF.scope === 'JOINT' ? Number(vF.mySharePct) : null,
          emergency: nRepeat ? false : vF.emergency,
          mustPay: !!nRepeat && vF.mustPay,
          note: vF.note,
          repeatMonths: nRepeat || null,
          initialBalance: !vGoal && !bSetupDone && vF.initialBalance ? vF.initialBalance : null,
          initialWalletId: !vGoal && vF.initialBalance ? Number(vF.initialWalletId) || null : null,
        },
      })
      toast.success(vGoal ? t('goalUpdated') : t('goalCreated'))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="form-box space-y-3 rounded-xl border border-line bg-sunken p-4">
      <h4 className="form-title font-semibold text-heading">{vGoal ? t('editGoal') : t('newGoal')}</h4>
      {!vGoal && (
        <div className="flex gap-2">
          {[
            ['PERSONAL', t('personalOnlyMe')],
            ['JOINT', t('jointWithV1', { v1: sPartnerName || 'partner' })],
          ].map(([k, s]) => (
            <button
              key={k}
              type="button"
              disabled={k === 'JOINT' && !sPartnerName}
              onClick={() => setF((o) => ({ ...o, scope: k }))}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
                vF.scope === k ? 'sel' : 'border border-line-strong bg-panel text-muted'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <FormField sLabel={t('goalName')} value={vF.name} maxLength={50} onChange={set('name')} placeholder={t('eGEmergencyFundLebaranVehicle')} />
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput sLabel={t('targetAmount')} sValue={vF.target} onChange={set('target')} />
        <FormField
          sLabel={t('deadlineOptional')}
          type="month"
          value={vF.deadline}
          onChange={set('deadline')}
          sHint={t('usedToCalculateHowMuchTo')}
        />
      </div>
      <div className="space-y-1">
        <label className="flex flex-wrap items-center gap-2 text-sm">
          <input type="checkbox" checked={vF.repeat} onChange={set('repeat')} disabled={vF.bHasItems && !vF.repeat} className="h-4 w-4" />
          {t('goalRepeatLabel')}
          {vF.repeat && (
            <>
              <input type="number" min={1} max={12} value={vF.repeatMonths} onChange={set('repeatMonths')} className="input w-20" aria-label={t('repeatEveryMonths')} />
              {t('monthsWord')}
            </>
          )}
        </label>
        {vF.repeat && (
          <>
            <p className="text-xs text-muted">
              {vF.deadline ? t('goalRepeatHint', { n: nRepeat }) : t('goalRepeatNeedDeadline')}
            </p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={vF.mustPay} onChange={set('mustPay')} className="mt-0.5 h-4 w-4" />
              <span>
                {t('goalMustPay')}
                <span className="block text-xs text-muted">{t('goalMustPayHint')}</span>
              </span>
            </label>
            <p className="text-xs text-muted">{t('goalRepeatRules')}</p>
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{t('goalOnlyHere')}</p>
          </>
        )}
        {vF.bHasItems && !vF.repeat && <p className="text-xs text-muted">{t('goalRepeatHasItems')}</p>}
      </div>
      {!vF.repeat && (
        <FormField sLabel={t('eventDateOptional')} type="date" value={vF.eventDate} onChange={set('eventDate')} sHint={t('eventDateHint')} />
      )}
      {vF.scope === 'JOINT' && (
        <FormField
          sLabel={t('myShareOfTheTargetPartnername', { partnerName: sPartnerName, v2: 100 - (Number(vF.mySharePct) || 0) })}
          type="number"
          min={1}
          max={99}
          sHint={t('eachPersonNeeds199If')}
          value={vF.mySharePct}
          onChange={set('mySharePct')}
        />
      )}
      {!vF.repeat && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={vF.emergency} onChange={toggleEmergency} className="h-4 w-4" />
          {t('thisIsAnEmergencyFund')}
        </label>
      )}
      {vF.emergency && !vF.repeat && (
        <p className="text-xs text-muted">
          {nSuggest > 0 ? (
            <>
              {t('suggestedTarget')} {formatRp(nSuggest)} = {vEFSuggest.Months} {t('months3')} {formatRp(nMonthly)} {t('efMustPayPerMonth')}{' '}
              {String(nSuggest) !== vF.target && (
                <button type="button" onClick={() => setF((o) => ({ ...o, target: String(nSuggest) }))} className="font-semibold text-link underline">
                  {t('useThis')}
                </button>
              )}
            </>
          ) : (
            t('aSuggestedTargetAppearsAfter1')
          )}
          {nSuggest > 0 && <EFParts vS={vEFSuggest} bJoint={vF.scope === 'JOINT'} />}
          <span className="mt-1 block text-muted">{t('onlyForEmergenciesJobLossIllness')}</span>
        </p>
      )}
      {!vGoal && !bSetupDone && sGoLive && (
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyInput
            sLabel={t('balanceAlreadySavedBeforeGoLive')}
            sValue={vF.initialBalance}
            onChange={set('initialBalance')}
            sHint={t('recordedOnGoliveItIsAlready', { goLive: sGoLive })}
          />
          {vF.initialBalance && (
            <label className="block">
              <span className="text-sm font-medium text-body">{t('keptInWallet')}</span>
              <select value={vF.initialWalletId} onChange={set('initialWalletId')} className="mt-1 w-full input">
                <option value="" disabled>{t('choose')}</option>
                {aWallets.map((w) => (
                  <option key={w.WalletId} value={w.WalletId}>
                    {w.Name} {t('free')} {formatRp(w.Free)})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <FormField sLabel={t('noteOptional')} value={vF.note} maxLength={200} onChange={set('note')} />
      <WhereToPut sHere="GOAL" />
      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="btn btn-primary">
          {bBusy ? t('saving') : t('save')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
      {confirmNode}
    </form>
  )
}
