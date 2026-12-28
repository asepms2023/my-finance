// =========================
// DUA AKSI TABUNGAN DI BUDGETS (periode berjalan, milik sendiri)
// 1) MoveLeftover: sisa jatah belanja periode lalu -> % ditabung (dibagi ke goal) + % ditambah ke jatah belanja
//    periode ini; sisanya tetap di dompet.
// 2) DepositTarget: setor sisa target tabungan periode ini ke goal (dibagi otomatis menurut urgensi).
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible } from '../../shared/Collapsible.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import SaveToGoals from './SaveToGoals.jsx'
import { t } from '../../i18n/index.js'
import { Calc } from '../../shared/Explain.jsx'

const sINPUT = 'input input-sm w-20 text-right'
const pct = (v) => Math.max(0, Math.min(100, Number(v) || 0))

export function MoveLeftover({ sPeriod, nRev, onDone }) {
  const toast = useToast()
  const [v, setV] = useState(null)
  const [nSave, setSave] = useState(50)
  const [nSpend, setSpend] = useState(50)
  const [bBusy, setBusy] = useState(false)

  useEffect(() => {
    apiFetch(`/budgets/${sPeriod}/leftover`)
      .then(setV)
      .catch(() => setV(null))
  }, [sPeriod, nRev])

  if (!v) return null
  // Tidak ada yang bisa dipindahkan: kartu tetap tampil dengan alasannya (bukan hilang diam-diam)
  if (v.Status === 'NOT_AVAILABLE' || v.Available <= 0) {
    const nOver = Number(v.Spent) - Number(v.Cap)
    const sWhy =
      v.Status === 'NOT_AVAILABLE'
        ? t('availableOnceYourFirstPeriodAfter')
        : Number(v.Leftover) <= 0
          ? nOver > 0
            ? Number(v.Penalty) > 0 && Number(v.Penalty) < nOver
              ? t('overLimitShortV1', { fromLabel: v.FromLabel, v2: formatRp(nOver), v3: formatRp(v.Penalty) })
              : t('fromlabelWentOverTheLimitBy', { fromLabel: v.FromLabel, v2: formatRp(nOver) })
            : t('fromlabelUsedTheWholeLimit', { fromLabel: v.FromLabel })
          : t('allV1FromFromlabelHasAlready', { v1: formatRp(v.Leftover), fromLabel: v.FromLabel })
    return (
      <Collapsible sTitle={t('leftoverFromLastPeriodRp0')} sSub={sWhy} className="text-sm">
        <p className="text-sm text-muted">{t('nothingToMoveThisPeriod')}</p>
        {nOver > 0 && Number(v.Leftover) <= 0 && v.Status !== 'NOT_AVAILABLE' && (
          <div className="mt-3 rounded-xl border border-line p-3">
            <Calc
              sMeaning={Number(v.Penalty) > 0 && Number(v.Penalty) < nOver ? t('penaltyMeaningUnsaved', { fromLabel: v.FromLabel }) : t('penaltyMeaning', { fromLabel: v.FromLabel })}
              aRows={[
                { sLabel: t('penaltySpent', { fromLabel: v.FromLabel }), nValue: v.Spent, sTo: '/transactions' },
                { sSign: '−', sLabel: t('penaltyCap', { fromLabel: v.FromLabel }), nValue: v.Cap },
                Number(v.Penalty) < nOver && { sSign: '−', sLabel: t('penaltyUnsaved'), nValue: nOver - Number(v.Penalty) },
              ]}
              vTotal={{ sLabel: t('penaltyCharged'), nValue: Number(v.Penalty) > 0 ? v.Penalty : nOver, bWarn: true }}
              aUsed={[{ sLabel: t('overspentLastPeriod') + ' (' + t('expenseCap') + ')' }]}
            />
          </div>
        )}
      </Collapsible>
    )
  }
  const nAvail = v.Available
  const bBad = nSave + nSpend > 100
  const nSaveAmt = bBad ? 0 : Math.floor((nAvail * nSave) / 100)
  const nSpendAmt = bBad ? 0 : Math.floor((nAvail * nSpend) / 100)
  const nKeep = nAvail - nSaveAmt - nSpendAmt

  async function send(vSave) {
    setBusy(true)
    try {
      await apiFetch(`/budgets/${sPeriod}/leftover`, {
        sMethod: 'POST',
        vBody: { carry: String(nSpendAmt), items: vSave?.items || [], fromWalletId: vSave?.fromWalletId, toWalletId: vSave?.toWalletId },
      })
      toast.success(t('leftoverMoved'))
      onDone()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Collapsible
      sTitle={t('leftoverFromLastPeriodV1', { v1: formatRp(nAvail) })}
      sSub={t('fromlabelLimitV2SpentV3V4', { fromLabel: v.FromLabel, v2: formatRp(v.Cap), v3: formatRp(v.Spent), v4: v.Saved + v.Carried > 0 ? t('v1AlreadyMoved', { v1: formatRp(v.Saved + v.Carried) }) : '' })}
      className="text-sm"
    >
      {v.Status === 'PLAN_NOT_SAVED' ? (
        <p className="text-sm text-warning">{t('saveThisPeriodSPlanFirst')}</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2">
              <span className="text-body">{t('save')}</span>
              <input type="number" min={0} max={100} value={nSave} onChange={(e) => setSave(pct(e.target.value))} className={sINPUT} aria-label={t('percentToSave')} />
              <span className="text-muted">% = {formatRp(nSaveAmt)}</span>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-body">{t('addToThisPeriodSSpending')}</span>
              <input type="number" min={0} max={100} value={nSpend} onChange={(e) => setSpend(pct(e.target.value))} className={sINPUT} aria-label={t('percentToSpend')} />
              <span className="text-muted">% = {formatRp(nSpendAmt)}</span>
            </label>
          </div>
          {bBad ? (
            <p className="text-xs text-danger">{t('saveSpendingCanBeAtMost')}</p>
          ) : (
            nKeep > 0 && <p className="text-xs text-muted">{formatRp(nKeep)} {t('isNotMovedAndStaysIn')}</p>
          )}
          {nSaveAmt > 0 ? (
            <SaveToGoals nAmount={nSaveAmt} sSubmitLabel={t('saveV1V2', { v1: formatRp(nSaveAmt), v2: nSpendAmt > 0 ? ` & add ${formatRp(nSpendAmt)} to spending` : '' })} fnSubmit={send} bBusy={bBusy} />
          ) : (
            nSpendAmt > 0 && (
              <button type="button" disabled={bBusy || bBad} onClick={() => send(null)} className="btn btn-primary">
                {bBusy ? t('saving') : t('addV1ToThisPeriodS', { v1: formatRp(nSpendAmt) })}
              </button>
            )
          )}
        </div>
      )}
    </Collapsible>
  )
}

export function DepositTarget({ nTarget, nDeposited, onDone }) {
  const toast = useToast()
  const [bBusy, setBusy] = useState(false)
  const nLeft = Math.max(0, nTarget - nDeposited)
  if (nLeft <= 0) {
    const sWhy =
      nTarget <= 0
        ? t('noSavingsTargetThisPeriod')
        : t('targetReachedV1DepositedOfV2', { v1: formatRp(nDeposited), v2: formatRp(nTarget) })
    return (
      <Collapsible sTitle={t('putSavingsIntoGoalsNothingLeft')} sSub={sWhy} className="text-sm">
        <p className="text-sm text-muted">
          {nTarget <= 0 ? t('setASavingsTargetInThe') : t('youCanStillDepositMoreFrom')}
        </p>
      </Collapsible>
    )
  }

  async function send(vSave) {
    setBusy(true)
    try {
      await apiFetch('/goals/deposit-many', { sMethod: 'POST', vBody: { ...vSave, note: t('savingsTarget2') } })
      toast.success(t('depositedToGoals'))
      onDone()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Collapsible sTitle={t('putSavingsIntoGoalsV1Left', { v1: formatRp(nLeft) })} sSub={t('splitAcrossYourGoalsByUrgency')} className="text-sm">
      <SaveToGoals nAmount={nLeft} sSubmitLabel={t('depositToGoals')} fnSubmit={send} bBusy={bBusy} />
    </Collapsible>
  )
}
