// Budget per kategori EXPENSE (opsional): total tidak boleh melebihi Expense Cap (Formula E langkah 8)
// Ringkas: hanya kategori yang punya budget atau sudah ada belanja; kategori lain lewat "Add a category".
// Usulan (Tahap D): rata-rata 3 periode selesai tanpa one-off (atau kecepatan belanja periode ini), tombol Use /
// Use all / Fit to cap hanya MENGISI kotak; tersimpan setelah Save. Tanda: too tight / too loose.
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import InfoTip from '../../shared/InfoTip.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { sLOCALE, t } from '../../i18n/index.js'
import SmartSelect from '../../shared/SmartSelect.jsx'
import { Calc, InfoIcon } from '../../shared/Explain.jsx'

const shortCode = (sCode) =>
  new Date(`${sCode}-01T00:00:00`).toLocaleDateString(sLOCALE, { month: 'short', year: '2-digit' })

// Penjelasan nama kategori (hover di laptop, ketuk di HP): asal usulan & riwayat singkat
function hint(r) {
  const a = [r.Fixed ? t('fixedNotCutByFitTo2') : t('flexibleCutByFitToCap')]
  if (r.Suggest != null) a.push(t('suggestedV1Suggestfrom', { v1: formatRp(r.Suggest), suggestFrom: r.SuggestFrom }))
  r.History?.forEach((h) => a.push(t('v1SpentV2V3', { v1: shortCode(h.Period), v2: formatRp(h.Actual), v3: h.Budget != null ? t('ofV1', { v1: formatRp(h.Budget) }) : '' })))
  if (r.Flag === 'tight') a.push(t('spentMoreThanTheLimit22'))
  if (r.Flag === 'loose') a.push(t('spentUnder60OfTheLimit2'))
  return a
}

function CategoryRow({ r, sValue, bEdit, onChange }) {
  const nB = Number(sValue || 0)
  const nPct = nB > 0 ? Math.min(100, (r.Spent / nB) * 100) : 0
  const bOver = nB > 0 && r.Spent > nB
  const bShowSug = bEdit && r.Suggest != null && Number(r.Suggest) > 0 && Number(r.Suggest) !== nB
  // Baris 1: nama lengkap (tidak dipotong) + kotak batas. Baris 2: bar + terpakai/sisa selebar baris. Baris 3: usulan.
  return (
    <div className="py-1.5">
      <div className="grid grid-cols-[1fr_8.5rem] items-center gap-x-3">
        <span className="text-sm break-words text-body">
          <InfoTip sTitle={r.Name} aLines={hint(r)}>
            {r.Name}
          </InfoTip>
          {r.Flag === 'tight' && <span className="ml-1 text-[10px] font-semibold text-danger">{t('tooTight')}</span>}
          {r.Flag === 'loose' && <span className="ml-1 text-[10px] font-semibold text-link">{t('tooLoose')}</span>}
        </span>
        <MoneyInput sValue={sValue} disabled={!bEdit} onChange={onChange} placeholder={t('noLimit')} aria-label={t('nameBudget', { name: r.Name })} />
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken">
        {nB > 0 && <div className={`h-full ${bOver ? 'bg-danger' : nPct > 80 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${nPct}%` }} />}
      </div>
      <div className="mt-0.5 flex flex-wrap justify-between gap-x-2 text-[11px]">
        <span className={bOver ? 'text-danger' : 'text-muted'}>
          {formatRp(r.Spent)}
          {nB > 0 && (bOver ? t('overV1', { v1: formatRp(r.Spent - nB) }) : t('v1Left', { v1: formatRp(nB - r.Spent) }))}
          {r.ForGoal > 0 && (
            <span className="ml-1 text-link" title={t('forGoalTip')}>· {t('catForGoal', { v1: formatRp(r.ForGoal) })}</span>
          )}
        </span>
        {bShowSug && (
          <span className="text-muted">
            {t('suggested')} {formatRp(r.Suggest)}{' '}
            <button type="button" onClick={() => onChange(String(r.Suggest))} className="font-semibold text-link hover:underline">
              {t('use')}
            </button>
          </span>
        )}
      </div>
    </div>
  )
}

export default function CategoryBudgets({ vData, onSaved }) {
  const toast = useToast()
  const aCats = vData.Categories
  const [vVal, setVal] = useState(() => Object.fromEntries(aCats.map((r) => [r.CategoryId, r.Budget != null ? String(r.Budget) : ''])))
  const [aExtra, setExtra] = useState([])
  const [bBusy, setBusy] = useState(false)
  const bEdit = vData.CanEdit
  const nCap = Number(vData.Cap.Cap)
  const nTotal = Object.values(vVal).reduce((n, s) => n + Number(s || 0), 0)
  const nGap = nCap - nTotal
  const aShown = aCats.filter((r) => r.Budget != null || r.Spent > 0 || r.ForGoal > 0 || aExtra.includes(r.CategoryId))
  const aHidden = aCats.filter((r) => !aShown.includes(r))
  const nWithBudget = aCats.filter((r) => r.Budget != null).length
  // kategori yang baru ditambahkan langsung terlihat (halaman yang memuatnya dibuka)
  const nLastAdded = aExtra.length ? Math.max(0, aShown.findIndex((r) => r.CategoryId === aExtra[aExtra.length - 1])) : 0

  // Use all: semua kategori yang punya usulan diisi usulannya (kategori tanpa usulan tidak diubah)
  function useAll() {
    setVal((o) => {
      const v = { ...o }
      aCats.forEach((r) => {
        if (r.Suggest != null && Number(r.Suggest) > 0) v[r.CategoryId] = String(r.Suggest)
      })
      return v
    })
    setExtra((a) => [...new Set([...a, ...aCats.filter((r) => r.Suggest != null && Number(r.Suggest) > 0).map((r) => r.CategoryId)])])
  }
  // Fit to cap: hanya kategori fleksibel dikecilkan proporsional (dibulatkan ke bawah 5.000); Fixed tetap
  function fitToCap() {
    const vFixed = new Set(aCats.filter((r) => r.Fixed).map((r) => r.CategoryId))
    const nFix = aCats.reduce((n, r) => n + (vFixed.has(r.CategoryId) ? Number(vVal[r.CategoryId] || 0) : 0), 0)
    const nFlex = nTotal - nFix
    if (nFlex <= 0) return toast.error(t('onlyFixedCategoriesHaveLimitsLower'))
    const nFactor = Math.max(0, (nCap - nFix) / nFlex)
    setVal((o) => {
      const v = { ...o }
      aCats.forEach((r) => {
        if (!vFixed.has(r.CategoryId) && Number(o[r.CategoryId] || 0) > 0)
          v[r.CategoryId] = String(Math.floor((Number(o[r.CategoryId]) * nFactor) / 5000) * 5000)
      })
      return v
    })
    const nCut = Math.round((1 - nFactor) * 100)
    toast.info(
      nCut > 50
        ? t('flexibleCategoriesCutByCutThe', { cut: nCut })
        : t('flexibleCategoriesCutByCutTo', { cut: nCut }),
    )
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/budgets/${vData.Period}/categories`, {
        sMethod: 'PUT',
        vBody: { rows: aCats.map((r) => ({ categoryId: r.CategoryId, amount: vVal[r.CategoryId] || null })) },
      })
      toast.success(t('categoryBudgetsSaved'))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Collapsible
      sTitle={t('categoryBudgets')}
      sSub={t('optionalV1', { v1: nWithBudget ? t('withbudgetSetV2OfV3', { withBudget: nWithBudget, v2: formatRp(nTotal), v3: formatRp(nCap) }) : t('splitTheExpenseCapByCategory') })}
    >
      <form onSubmit={submit} noValidate className="space-y-2">
        <p className="text-xs text-muted">
          {nGap < 0 ? (
            <b className="text-danger">{t('catBudOverV1', { v1: formatRp(-nGap) })}</b>
          ) : (
            <span>{t('catBudLeftV1', { v1: formatRp(nGap) })}</span>
          )}
          <InfoIcon sTitle={t('calcCategoryBudgets')}>
            <Calc
              aRows={[
                { sLabel: t('expenseCap'), nValue: nCap },
                { sSign: '−', sLabel: t('calcCatTotal'), nValue: nTotal },
              ]}
              vTotal={{ sLabel: nGap < 0 ? t('calcOverCap') : t('notAssigned2'), nValue: nGap, bWarn: nGap < 0 }}
              sMeaning={t('onlyForWatchingWhereMoneyGoes')}
            />
          </InfoIcon>
        </p>
        {(vData.LumpyDue || []).length > 0 && (
          <div className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
            {vData.LumpyDue.map((d) => (
              <p key={d.Name + d.Due}>{t('lumpyDueRow', { name: d.Name, amount: formatRp(d.Amount), n: d.Every })}</p>
            ))}
            <p className="mt-0.5 text-muted">{t('lumpyDueHint')}</p>
          </div>
        )}
        {bEdit && (
          <div className="flex flex-wrap gap-3 text-xs">
            {aCats.some((r) => r.Suggest != null && Number(r.Suggest) > 0) && (
              <button type="button" onClick={useAll} className="font-semibold text-link hover:underline" title={t('fillEveryCategoryWithItsSuggestion')}>
                {t('useAllSuggestions')}
              </button>
            )}
            {nGap < 0 && (
              <button type="button" onClick={fitToCap} className="font-semibold text-danger hover:underline" title={t('cutFlexibleCategoriesByTheSame')}>
                {t('fitToCap')}
              </button>
            )}
          </div>
        )}
        {aShown.length === 0 && <p className="text-sm text-muted">{t('noSpendingYetThisPeriod')}</p>}
        <PagedList
          aItems={aShown}
          nStartAt={nLastAdded}
          renderItem={(r) => (
            <CategoryRow key={r.CategoryId} r={r} sValue={vVal[r.CategoryId]} bEdit={bEdit} onChange={(v) => setVal((o) => ({ ...o, [r.CategoryId]: v }))} />
          )}
        />
        {bEdit && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {aHidden.length > 0 && (
              <SmartSelect
                value=""
                onChange={(e) => setExtra((a) => [...a, Number(e.target.value)])}
                className="input input-sm"
              >
                <option value="" disabled>{t('addACategory')}</option>
                {aHidden.map((r) => (
                  <option key={r.CategoryId} value={r.CategoryId}>
                    {r.Name}
                  </option>
                ))}
              </SmartSelect>
            )}
            {/* tombol nonaktif harus menjelaskan alasannya (dulu hanya abu-abu tanpa keterangan) */}
            {nGap < 0 && (
              <span className="ml-auto text-right text-xs text-danger">
                {t('canTSaveLimitsAre')} {formatRp(-nGap)} {t('overTheExpenseCap')}{formatRp(nCap)}).
                <br />
                {t('lowerSomeLimitsOrPress')} <b>{t('fitToCap')}</b>.
              </span>
            )}
            <button type="submit" disabled={bBusy || nGap < 0} className={`${nGap < 0 ? '' : 'ml-auto '}btn btn-primary`}>
              {bBusy ? t('saving') : t('saveBudgets')}
            </button>
          </div>
        )}
      </form>
    </Collapsible>
  )
}
