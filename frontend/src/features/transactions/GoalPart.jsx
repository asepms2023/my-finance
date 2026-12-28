// =========================
// BAGIAN "UNTUK GOAL" DI FORM TRANSAKSI (expense)
// - Pilih goal + pos / kelompok / item
// - Bayar dari: Tabungan goal / Uang bulanan / Campuran (sebagian tabungan + sebagian bulanan -> 2 catatan)
//   Uang bulanan untuk item goal = setoran goal bulan ini (bukan Expense Cap; kelebihan dari target setor tetap mengurangi Cap)
// - Uang bulanan + item bersama: tawarkan split bill dengan pasangan (persen bisa diubah)
// Nilai dikirim ke parent lewat onChange({ on, goalId, itemId, from, holdWalletId, splitOn, myPct })
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { useAuth } from '../../shared/AuthContext.jsx'
import { formatRp } from '../../shared/money.js'
import { t } from '../../i18n/index.js'
import SmartSelect from '../../shared/SmartSelect.jsx'

export const vGOAL_EMPTY = { on: false, goalId: '', itemId: '', from: 'MONTHLY', holdWalletId: '', splitOn: false, myPct: 50, markDone: true, goalPart: '' }

// Campuran: dua catatan (tabungan goal + uang bulanan); tampilkan pembagian dan alasan bila belum bisa disimpan
export function mixedOk(nAmount, nGoal) {
  return nGoal > 0 && nGoal < nAmount
}

function MixedNote({ nAmount, nGoal, nHold }) {
  const bOver = nHold != null && nGoal > nHold
  const sWhy = !(nAmount > 0) ? t('mixedNeedAmount') : !(nGoal > 0) ? t('mixedNeedGoal') : nGoal >= nAmount ? t('mixedTooMuch') : bOver ? t('mixedOverHold', { amount: formatRp(nHold) }) : null
  return (
    <div className="text-xs">
      {sWhy ? <p className="text-warning">{sWhy}</p> : (
        <p className="text-muted">{t('mixedSplit', { goal: formatRp(nGoal), monthly: formatRp(nAmount - nGoal) })}</p>
      )}
      <p className="mt-1 text-muted">{t('payFromMonthlyHint')}</p>
    </div>
  )
}

export default function GoalPart({ vVal, onChange, bEdit, nAmount, sPartner, onAmount, onPrefill }) {
  const { vUser } = useAuth()
  const [aGoals, setGoals] = useState(null)
  const [bTouched, setTouched] = useState(false)
  const set = (v) => onChange({ ...vVal, ...v })

  useEffect(() => {
    if (!vVal.on || aGoals) return
    apiFetch('/goals/item-options')
      .then(setGoals)
      .catch(() => setGoals([]))
  }, [vVal.on, aGoals])

  const vGoal = aGoals?.find((g) => String(g.GoalId) === String(vVal.goalId))
  const vItem = vGoal?.Items.find((i) => String(i.ItemId) === String(vVal.itemId))
  const aHold = vGoal?.Holdings || []
  const nHold = aHold.find((w) => String(w.WalletId) === String(vVal.holdWalletId))?.Amount
  const sMe = String(vUser?.UserId)
  const nItemMyPct = vItem?.Split ? (vItem.Split[sMe] ?? 100) : 100
  const bShared = vGoal?.Scope === 'JOINT' && nItemMyPct < 100

  // pilih item: persen split ikut item
  function pickItem(sId) {
    const v = vGoal?.Items.find((i) => String(i.ItemId) === sId)
    const n = v?.Split ? (v.Split[sMe] ?? 100) : 100
    setTouched(false)
    set({ itemId: sId, myPct: n, splitOn: false, markDone: v?.Kind === 'ITEM' && Number(nAmount) > 0 && Number(nAmount) >= Number(v.Remaining) })
  }

  // isi otomatis (tetap bisa diubah): kategori terakhir untuk goal ini; dari uang bulanan -> "sekali saja" tercentang
  // supaya belanja nikah tidak merusak rata-rata belanja bulanan & dana darurat
  useEffect(() => {
    if (bEdit || !vVal.on || !vGoal || !onPrefill) return
    onPrefill({ categoryId: vGoal.LastCatId, bOneOff: false })  // bayar item goal sudah di luar rata-rata belanja
  }, [vVal.on, vGoal?.GoalId, vVal.from]) // eslint-disable-line react-hooks/exhaustive-deps

  // "sudah lunas" otomatis hanya kalau nominal menutup sisa bayar; DP / cicilan dibiarkan belum lunas
  const nRem = Number(vItem?.Remaining ?? 0)
  const nMyRem = Number(vItem?.MyRemaining ?? nRem)
  const bOverMine = bShared && Number(nAmount) > nMyRem + 0.5
  const bCovers = Number(nAmount) > 0 && Number(nAmount) >= nRem
  useEffect(() => {
    if (bEdit || bTouched || vItem?.Kind !== 'ITEM' || vVal.markDone === bCovers) return
    onChange({ ...vVal, markDone: bCovers })
  }, [bCovers, vItem?.ItemId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`rounded-xl border p-3 ${vVal.on ? 'border-accent/40 bg-accent-soft/40' : 'border-line'}`}>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
        <input type="checkbox" checked={vVal.on} onChange={(e) => set({ on: e.target.checked })} className="h-4 w-4" />
        {t('forAGoal')} <span className="font-normal text-muted">({t('optional')})</span>
      </label>
      {vVal.on && !aGoals && <p className="mt-2 text-xs text-muted">{t('loading')}</p>}
      {vVal.on && aGoals && aGoals.length === 0 && <p className="mt-2 text-xs text-muted">{t('noActiveGoals')}</p>}
      {vVal.on && aGoals?.length > 0 && (
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-body">{t('goal')}</span>
              <SmartSelect value={vVal.goalId} onChange={(e) => set({ goalId: e.target.value, itemId: '', holdWalletId: '' })} className="mt-1 w-full input">
                <option value="" disabled>{t('choose')}</option>
                {aGoals.map((g) => (
                  <option key={g.GoalId} value={g.GoalId}>{g.Name}</option>
                ))}
              </SmartSelect>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-body">{t('posItem')}</span>
              <SmartSelect value={vVal.itemId} onChange={(e) => pickItem(e.target.value)} className="mt-1 w-full input" disabled={!vGoal}>
                <option value="" disabled>{vGoal && vGoal.Items.length === 0 ? t('noPosYet') : t('choose')}</option>
                {vGoal?.Items.map((i) => (
                  <option key={i.ItemId} value={i.ItemId}>{i.Path}</option>
                ))}
              </SmartSelect>
            </label>
          </div>

          {!bEdit && vGoal && (
            <div>
              <span className="text-sm font-medium text-body">{t('payFrom')}</span>
              <div className="seg mt-1 flex w-full" role="group">
                {[
                  ['GOAL', t('payFromGoal')],
                  ['MONTHLY', t('payFromMonthly')],
                  ['MIXED', t('payFromMixed')],
                ].map(([k, s]) => (
                  <button key={k} type="button" className="flex-1" aria-pressed={vVal.from === k} onClick={() => set({ from: k, splitOn: false })}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!bEdit && vVal.from !== 'MONTHLY' && vGoal && (
            aHold.length === 0 ? (
              <p className="rounded-lg bg-warning-soft p-2 text-xs text-warning">{t('goalNoSavingsYou', { goal: vGoal.Name })}</p>
            ) : (
              <label className="block">
                <span className="text-sm font-medium text-body">{t('takeFromWallet')}</span>
                <SmartSelect value={vVal.holdWalletId} onChange={(e) => set({ holdWalletId: e.target.value })} className="mt-1 w-full input">
                  <option value="" disabled>{t('choose')}</option>
                  {aHold.map((w) => (
                    <option key={w.WalletId} value={w.WalletId}>
                      {w.Name} · {t('goalSavingsShort')} {formatRp(w.Amount)}
                    </option>
                  ))}
                </SmartSelect>
                {vVal.from === 'MIXED' && (
                  <span className="mt-2 block">
                    <span className="text-sm font-medium text-body">{t('mixedFromGoal')}</span>
                    <span className="mt-1 flex items-center gap-2">
                      <input type="number" min={0} inputMode="numeric" value={vVal.goalPart} placeholder="0"
                        onChange={(e) => set({ goalPart: e.target.value })} className="input w-40" />
                      {nHold != null && nAmount > 0 && (
                        <button type="button" className="text-xs text-link hover:underline"
                          onClick={() => set({ goalPart: String(Math.max(0, Math.min(Math.floor(nHold), Math.round(nAmount) - 1))) })}>
                          {t('mixedUseAll')}
                        </button>
                      )}
                    </span>
                  </span>
                )}
                {nHold != null && nAmount > 0 && vVal.from === 'GOAL' && (
                  <span className={`mt-1 block text-xs ${nAmount > nHold ? 'font-semibold text-danger' : 'text-muted'}`}>
                    {nAmount > nHold
                      ? t('goalSavingsShortBy', { goal: vGoal.Name, left: formatRp(nHold), short: formatRp(nAmount - nHold) })
                      : t('goalSavingsAfter', { left: formatRp(nHold - nAmount) })}
                  </span>
                )}
              </label>
            )
          )}

          {vGoal && vVal.from === 'MIXED' && !bEdit && (
            <MixedNote nAmount={nAmount} nGoal={Number(vVal.goalPart || 0)} nHold={nHold} />
          )}
          {vGoal && vVal.from !== 'MIXED' && (
            <p className="text-xs text-muted">{vVal.from === 'GOAL' && !bEdit ? t('payFromGoalHint') : t('payFromMonthlyHint')}</p>
          )}

          {!bEdit && vItem && vItem.Kind === 'ITEM' && onAmount && (
            <p className="flex flex-wrap gap-x-3 text-xs text-muted">
              {bShared && (
                <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onAmount(String(Math.round(nMyRem)))}>
                  {t('fillMyShare', { amount: formatRp(nMyRem) })}
                </button>
              )}
              <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onAmount(String(Math.max(0, Math.round(nRem))))}>
                {t('fillWholeItem', { amount: formatRp(Math.max(0, nRem)) })}
              </button>
            </p>
          )}

          {!bEdit && vItem && (
            <label className="flex cursor-pointer items-start gap-2 text-sm text-body">
              <input type="checkbox" checked={vVal.markDone} onChange={(e) => { setTouched(true); set({ markDone: e.target.checked }) }} className="mt-0.5 h-4 w-4" />
              <span>
                {t('markItemDone')}
                <span className="block text-xs text-muted">{t('markItemDoneHint')}</span>
                {vVal.markDone && !bCovers && nRem > 0 && (
                  <span className="block text-xs text-warning">{t('markDoneShort', { amount: formatRp(nRem) })}</span>
                )}
              </span>
            </label>
          )}

          {!bEdit && vVal.from === 'MONTHLY' && bShared && sPartner && bOverMine && !vVal.splitOn && (
            <p className="rounded-lg border border-warning/40 bg-warning-soft px-2.5 py-2 text-xs text-warning">
              {t('overMyShare', { amount: formatRp(Number(nAmount) - nMyRem), partner: sPartner })}
            </p>
          )}

          {!bEdit && vVal.from === 'MONTHLY' && bShared && sPartner && (
            <div className="rounded-lg border border-line bg-panel p-2.5 text-sm">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={vVal.splitOn}
                  onChange={(e) =>
                    set({
                      splitOn: e.target.checked,
                      // talangi: bagian saya = sisa bagian saya, sisanya jadi utang pasangan
                      ...(e.target.checked && bOverMine && nAmount > 0 ? { myPct: Math.max(0, Math.min(99, Math.round((nMyRem / nAmount) * 100))) } : {}),
                    })
                  }
                  className="h-4 w-4"
                />
                {t('alsoSplitWith', { partner: sPartner })}
              </label>
              {vVal.splitOn && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>{t('myPart')}</span>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={vVal.myPct}
                    onChange={(e) => set({ myPct: Math.max(0, Math.min(99, Number(e.target.value) || 0)) })}
                    className="input input-sm w-20"
                  />
                  <span>%</span>
                  {nAmount > 0 && (
                    <span>
                      · {t('partnerOwes', { partner: sPartner, amount: formatRp(Math.round((nAmount * (100 - vVal.myPct)) / 100)) })}
                    </span>
                  )}
                </div>
              )}
              <p className="mt-1 text-xs text-muted">{t('splitOfferHint', { pct: nItemMyPct })}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
