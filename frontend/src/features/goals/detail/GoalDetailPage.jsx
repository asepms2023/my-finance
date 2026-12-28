// =========================
// DETAIL GOAL BER-POS: Hari-H (opsional) + tab Anggaran / Persiapan
// Tab Anggaran: ringkasan + cari / filter / urutkan + tampilan Pohon (laptop) / Kartu (HP) / Tabel (keduanya).
// Tab Persiapan: hanya kalau goal punya Hari-H (agenda, lihat ../agenda/PrepTab.jsx). Dashboard & Setoran menyusul.
// Pilihan tab & tampilan diingat.
// =========================
import { useDemo } from '../../../shared/demo.js'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import useFocusTarget from '../../../shared/useFocusTarget.js'
import { apiDownload, apiFetch } from '../../../shared/api.service.js'
import { Notice } from '../../../shared/AuthCard.jsx'
import FilterBar from '../../../shared/FilterBar.jsx'
import InfoTip from '../../../shared/InfoTip.jsx'
import Segmented from '../../../shared/Segmented.jsx'
import MoreMenu from '../../../shared/MoreMenu.jsx'
import { useConfirm } from '../../../shared/useConfirm.jsx'
import { useToast } from '../../../shared/Toast.jsx'
import { useSticky } from '../../../shared/sticky.js'
import { fetchFresh, peek } from '../../../shared/swr.js'
import Sheet from '../../../shared/Sheet.jsx'
import { formatRp } from '../../../shared/money.js'
import { t } from '../../../i18n/index.js'
import TransactionForm from '../../transactions/TransactionForm.jsx'
import PrepTab from '../agenda/PrepTab.jsx'
import { fmtDate } from '../../../shared/dates.js'
import FormField from '../../../shared/FormField.jsx'
import ItemForm from './ItemForm.jsx'
import { TermsForm } from './Terms.jsx'
import SetoranTab from './SetoranTab.jsx'
import GoalDashboard from './GoalDashboard.jsx'
import ItemCards from './ItemCards.jsx'
import ItemTable from './ItemTable.jsx'
import ItemTree from './ItemTree.jsx'
import ImportSheet from './ImportSheet.jsx'
import LinkSheet from './LinkSheet.jsx'
import { aSORTS, effJenis, isFiltering, leaves, shapeTree, statusKeys, statusOptions } from './budgetModel.js'
import { useReloadOnLang } from '../../../shared/events.js'
import { Note } from '../../../shared/Explain.jsx'
import { codeLabel } from '../../../shared/codeLabel.js'

const vF0 = { sText: '', aStatus: [], aWho: [], aPos: [], aJenis: [] }
const sMQ = '(max-width: 639px)'
function useIsPhone() {
  const [b, setB] = useState(() => window.matchMedia(sMQ).matches)
  useEffect(() => {
    const vMq = window.matchMedia(sMQ)
    const fn = (e) => setB(e.matches)
    vMq.addEventListener('change', fn)
    return () => vMq.removeEventListener('change', fn)
  }, [])
  return b
}
const readView = (k, s) => {
  try {
    return localStorage.getItem(k) || s
  } catch {
    return s
  }
}
const saveView = (k, s) => {
  try {
    localStorage.setItem(k, s)
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
}

function flatten(aNodes, sPrefix = '') {
  return aNodes.flatMap((n) => {
    const sPath = sPrefix ? `${sPrefix} › ${n.Name}` : n.Name
    return [{ ItemId: n.ItemId, Path: sPath, Kind: n.Kind, Node: n }, ...flatten(n.Children, sPath)]
  })
}

function Chip({ bGood, children }) {
  return (
    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${bGood ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
      {children}
    </span>
  )
}

function Card({ sTitle, sValue, children, sTip }) {
  return (
    <div className="card min-w-0 flex-1 basis-40 px-4 py-3">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">
        {sTip ? <InfoTip sTitle={sTitle} aLines={[sTip]}>{sTitle}</InfoTip> : sTitle}
      </p>
      <p className="mt-1 text-base font-bold text-heading tabular-nums sm:text-lg">{sValue}</p>
      <div className="text-xs text-muted">{children}</div>
    </div>
  )
}

export default function GoalDetailPage() {
  const { goalId } = useParams()
  const [vData, setData] = useState(() => peek(`/goals/${goalId}/items`)) // tampil langsung dari data terakhir
  const [sErr, setErr] = useState('')
  const [aOpen, setOpenArr] = useSticky(`goal.${goalId}.open`, [])
  const vOpen = useMemo(() => new Set(aOpen), [aOpen])
  const setOpen = (x) => setOpenArr((o) => [...(typeof x === 'function' ? x(new Set(o)) : x)])
  const [vSheet, setSheet] = useState(null) // {type:'add'|'edit'|'pay'|'link', node}
  const [vOptions, setOptions] = useState(null)
  const [vF, setF] = useSticky(`goal.${goalId}.filter`, vF0)
  const [sSort, setSort] = useSticky(`goal.${goalId}.sort`, 'order')
  const bPhone = useIsPhone()
  const sViewKey = bPhone ? 'myf.goalView.phone' : 'myf.goalView.desk'
  const [vViews, setViews] = useState(() => ({
    'myf.goalView.phone': readView('myf.goalView.phone', 'cards'),
    // tablet tegak (< 1024 px): awal Kartu, karena tabel Pohon lebih lebar dari layar
    'myf.goalView.desk': readView('myf.goalView.desk', window.matchMedia('(max-width: 1023px)').matches ? 'cards' : 'tree'),
  }))
  const sView = vViews[sViewKey]
  const setView = (s) => (saveView(sViewKey, s), setViews((o) => ({ ...o, [sViewKey]: s })))
  const toast = useToast()
  const [ask, confirmNode] = useConfirm()

  const load = useCallback(() => {
    fetchFresh(`/goals/${goalId}/items`, setData, (e) => setErr(e.message))
  }, [goalId])
  useEffect(load, [load])
  useReloadOnLang(load)
  // Persiapan: dimuat kalau goal punya Hari-H (angka merah di tab = agenda terlambat)
  const [sTab, setTab] = useSticky(`goal.${goalId}.tab`, 'budget')
  const [vAgenda, setAgenda] = useState(() => peek(`/goals/${goalId}/agenda`))
  const sEvent = vData?.EventDate || null
  const loadAgenda = useCallback(() => {
    fetchFresh(`/goals/${goalId}/agenda`, setAgenda, () => setAgenda(null))
  }, [goalId])
  useEffect(() => {
    if (sEvent) loadAgenda()
  }, [sEvent, loadAgenda])
  const bPrep = Boolean(sEvent)
  const nLate = vAgenda?.Items?.filter((a) => a.Late).length || 0

  const aFlat = useMemo(() => (vData ? flatten(vData.Items) : []), [vData])
  // Setoran: rencana dana vs jatuh tempo (goal ber-pos)
  const bSetor = aFlat.length > 0
  const [vSetor, setSetor] = useState(() => peek(`/goals/${goalId}/setoran`))
  const loadSetor = useCallback(() => {
    fetchFresh(`/goals/${goalId}/setoran`, setSetor, () => setSetor(null))
  }, [goalId])
  useEffect(() => {
    if (bSetor) loadSetor()
  }, [bSetor, vData, loadSetor])
  const sShowTab = (sTab === 'prep' && bPrep) || ((sTab === 'setoran' || sTab === 'dash') && bSetor) ? sTab : 'budget'
  // dibuka dari link Expense: ?focus=item-<id> -> jalurnya dibuka, filter dikosongkan, baris disorot
  const [vParams] = useSearchParams()
  const sFocusP = vParams.get('focus') || ''
  const iFocus = sFocusP.startsWith('item-') ? Number(sFocusP.slice(5)) : 0
  const sNonce = vParams.get('n') || ''
  const aFocusIds = useMemo(() => {
    const find = (a, anc) => {
      for (const n of a) {
        if (n.ItemId === iFocus) return [...anc, n.ItemId]
        const r = find(n.Children, [...anc, n.ItemId])
        if (r) return r
      }
      return null
    }
    return vData && iFocus ? find(vData.Items, []) || [] : []
  }, [vData, iFocus])
  useEffect(() => {
    if (!aFocusIds.length) return
    setTab('budget')
    setF(vF0)
    setOpenArr((o) => [...new Set([...o, ...aFocusIds.slice(0, -1)])])
  }, [aFocusIds.join(','), sNonce]) // eslint-disable-line react-hooks/exhaustive-deps
  useFocusTarget(Boolean(vData) && aFocusIds.length > 0)
  // dari kartu: ?tab=prep -> buka tab Persiapan
  const sTabP = vParams.get('tab')
  useEffect(() => {
    if (sTabP === 'prep' || sTabP === 'setoran' || sTabP === 'dash') setTab(sTabP)
  }, [sTabP, sNonce]) // eslint-disable-line react-hooks/exhaustive-deps
  const aShaped = useMemo(() => (vData ? shapeTree(vData, vData.Items, vF, sSort) : []), [vData, vF, sSort])
  const aAllLeaves = useMemo(() => (vData ? leaves(vData.Items) : []), [vData])
  const bFilter = isFiltering(vF)
  const toggle = (id) => setOpen((o) => {
    const n = new Set(o)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  const done = () => {
    setSheet(null)
    load()
    if (sEvent) loadAgenda()
  }
  const bDemo = useDemo()
  async function exportXlsx() {
    try {
      const sName = await apiDownload(`/goals/${goalId}/export`, 'anggaran.xlsx')
      toast.success(t('downloadedName', { name: sName }))
    } catch (e) {
      toast.error(e.message)
    }
  }
  async function matchKids(v) {
    const bOk = await ask({ sTitle: t('matchKidsConfirmT', { name: v.Name }), sBody: t('matchKidsConfirmB'), sOk: t('matchKidsOk') })
    if (!bOk) return
    try {
      await apiFetch(`/goals/items/${v.ItemId}/clear-envelope`, { sMethod: 'POST' })
      toast.success(t('saved'))
      load()
    } catch (e) {
      toast.error(e.message)
    }
  }
  // nAmount / sNote: dari "Bayar termin ini" (nominal sisa termin)
  async function openPay(v, nAmount, sNote) {
    if (!vOptions) setOptions(await apiFetch('/transactions/options').catch(() => null))
    setSheet({ type: 'pay', node: v, nAmount, sNote })
  }

  if (sErr) return <div className="page"><Notice>{sErr}</Notice></div>
  if (!vData) return <div className="page"><p className="text-sm text-muted">{t('loading')}</p></div>
  const bCanWrite = vData.CanEdit && vData.Status !== 'CANCELLED'
  const S = vData.Summary
  // goal berulang (premi per N bulan, dll.) tidak punya rincian: cukup setor / tarik dari kartu goal
  if (vData.RepeatMonths) {
    return (
      <div className="page space-y-4">
        <Link to="/savings" className="text-xs text-link hover:underline">← Savings Goals</Link>
        <h1 className="text-xl font-bold text-heading">{vData.Name}</h1>
        <div className="rounded-xl bg-sunken p-4 text-sm text-body">
          <p>{t('goalRepeatNoDetail', { n: vData.RepeatMonths })}</p>
          <Link to="/savings" className="mt-2 inline-block font-semibold text-link hover:underline">{t('goalRepeatBack')}</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page space-y-4">
      <div>
        <Link to="/savings" className="text-xs text-link hover:underline">← Savings Goals</Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-heading">{vData.Name}</h1>
          {vData.Scope === 'JOINT' && (
            <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold text-link">
              {t('joint')} · {vData.People.map((p) => `${p.Name} ${p.DefaultPct}%`).join(' / ')}
            </span>
          )}
          {vData.Status !== 'ACTIVE' && <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{codeLabel(vData.Status)}</span>}
        </div>
        <EventLine vData={vData} onEdit={() => setSheet({ type: 'event' })} />
      </div>

      {/* tab menempel di atas saat digulir */}
      <div className="sticky -top-4 z-30 -mx-4 flex flex-nowrap items-center gap-1 overflow-x-auto overflow-y-hidden whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-line bg-page/95 px-4 pt-1 backdrop-blur lg:-top-7 lg:-mx-7 lg:px-7">
        {[['budget', t('tabBudget')], ...(bPrep ? [['prep', t('tabPrep')]] : []), ...(bSetor ? [['dash', t('tabDashboard')], ['setoran', t('tabDeposits')]] : [])].map(([k, s]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            aria-pressed={sShowTab === k}
            className={`-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm font-bold ${sShowTab === k ? 'border-accent text-link' : 'border-transparent text-muted hover:text-body'}`}
          >
            {s}
            {k === 'prep' && nLate > 0 && <span className="ml-1.5 rounded-full bg-danger-soft px-1.5 text-[11px] text-danger" title={t('agLateCount', { n: nLate })}>{nLate}</span>}
            {k === 'setoran' && vSetor?.Warning && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-danger align-middle" title={t('stTabShort')} />}
          </button>
        ))}
      </div>

      {sShowTab === 'dash' ? (
        <GoalDashboard vData={vData} vAgenda={bPrep ? vAgenda : null} vSetor={vSetor} onTab={setTab} />
      ) : sShowTab === 'setoran' ? (
        vSetor ? (
          <SetoranTab
            vS={vSetor}
            bPhone={bPhone}
            onSaved={loadSetor}
            onTerms={(iId) => {
              const v = aFlat.find((n) => n.ItemId === iId)
              if (v) setSheet({ type: 'terms', node: v })
            }}
          />
        ) : (
          <p className="text-sm text-muted">{t('loading')}</p>
        )
      ) : sShowTab === 'prep' ? (
        <PrepTab vGoal={vData} vList={vAgenda} vSetor={vSetor} aFlat={aFlat} bPhone={bPhone} onReload={() => (loadAgenda(), load())} />
      ) : (
      <>
      <div className="flex flex-wrap gap-3">
        <Card sTitle={t('targetStart')} sValue={formatRp(S.TargetStart)} sTip={t('targetStartTip')}>{t('targetStartSub')}</Card>
        <Card sTitle={t('totalBudget')} sValue={formatRp(S.Budget)} sTip={t('totalBudgetTip')}>
          <Chip bGood={S.BudgetVsStart <= 0}>
            {S.BudgetVsStart <= 0 ? '−' : '+'}{formatRp(Math.abs(S.BudgetVsStart))} {t('vsTargetStart')}
          </Chip>
        </Card>
        <Card sTitle={t('totalActual')} sValue={formatRp(S.Actual)} sTip={t('totalActualTip')}>
          {S.Actual > 0 ? (
            <Chip bGood={S.Diff >= 0}>
              {S.Diff >= 0 ? '+' : '−'}{formatRp(Math.abs(S.Diff))} {S.Diff >= 0 ? t('saved2') : t('over')}
            </Chip>
          ) : (
            t('nothingBoughtYet')
          )}
        </Card>
        <Card sTitle={t('paid')} sValue={formatRp(S.Paid)} sTip={t('paidTip')}>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
            <div className="h-full rounded-full bg-accent" style={{ width: `${S.Budget > 0 ? Math.min(100, (S.Paid / S.Budget) * 100) : 0}%` }} />
          </div>
          <p className="mt-1">{t('paidSplitSub', { goal: formatRp(S.PaidFromGoal), monthly: formatRp(S.PaidMonthly) })}</p>
        </Card>
        <Card sTitle={t('remainingToPay')} sValue={formatRp(S.Remaining)}>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
            <div className="h-full rounded-full bg-accent" style={{ width: `${S.Leaves ? (S.Done / S.Leaves) * 100 : 0}%` }} />
          </div>
          <p className="mt-1">{t('itemsDoneOf', { done: S.Done, total: S.Leaves })}</p>
        </Card>
      </div>

      {vData.People.length > 1 && (
        <div className="card grid gap-x-6 gap-y-3 px-4 py-3 text-sm md:grid-cols-[auto_1fr_1fr] md:items-center">
          <span className="font-semibold text-heading">
            <InfoTip sTitle={t('owePerPerson')} aLines={[t('owePerPersonTip')]}>{t('owePerPerson')}</InfoTip>
          </span>
          {vData.People.map((p, i) => (
            <div key={p.UserId} className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: i ? '#2dd4bf' : '#60a5fa' }} />
                  {p.Name} <b className="tabular-nums">{formatRp(p.Owe)}</b>
                </span>
                <span className="text-xs text-muted">
                  {t('ppPaid')} {formatRp(p.Paid ?? 0)} · {t('ppLeft')} <b className="text-body tabular-nums">{formatRp(p.Left ?? p.Owe)}</b>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
                <div className="h-full rounded-full" style={{ width: `${p.Owe > 0 ? Math.min(100, ((p.Paid ?? 0) / p.Owe) * 100) : 0}%`, background: i ? '#2dd4bf' : '#60a5fa' }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <FilterBar
        sText={vF.sText}
        onText={(s) => setF((o) => ({ ...o, sText: s }))}
        sPlaceholder={t('searchPosItem')}
        aSelects={[
          { sKey: 'status', sLabel: t('status'), aValue: vF.aStatus, onChange: (a) => setF((o) => ({ ...o, aStatus: a })), aOptions: statusOptions().filter(([k]) => aAllLeaves.some((x) => statusKeys(x.v).includes(k))) },
          ...(vData.Scope === 'JOINT' && vData.People.length > 1
            ? [{ sKey: 'who', sLabel: t('colWho'), aValue: vF.aWho, onChange: (a) => setF((o) => ({ ...o, aWho: a })), aOptions: [...vData.People.map((p) => [`u${p.UserId}`, t('whoOnly', { name: p.Name })]), ['both', t('whoBoth')]] }]
            : []),
          { sKey: 'pos', sLabel: t('kindPos'), aValue: vF.aPos, onChange: (a) => setF((o) => ({ ...o, aPos: a })), aOptions: vData.Items.map((p) => [String(p.ItemId), p.Name]) },
          { sKey: 'jenis', sLabel: t('colJenis'), aValue: vF.aJenis, onChange: (a) => setF((o) => ({ ...o, aJenis: a })), aOptions: [...new Set(aAllLeaves.map((x) => effJenis(x.v, x.aAnc)).filter(Boolean))].sort().map((s) => [s, s]) },
        ]}
        vSort={{ sValue: sSort, onChange: setSort, aOptions: aSORTS.map(([k, s]) => [k, t(s)]) }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          sLabel={t('viewAs')}
          sValue={sView}
          onChange={setView}
          aOptions={bPhone ? [['cards', t('viewCards')], ['table', t('viewTable')]] : [['tree', t('viewTree')], ['cards', t('viewCards')], ['table', t('viewTable')]]}
        />
        {sView === 'tree' && !bPhone && !bFilter && (
          <>
            <button type="button" className="btn btn-sm" onClick={() => setOpen(new Set(aFlat.map((n) => n.ItemId)))}>⊞ {t('expandAll')}</button>
            <button type="button" className="btn btn-sm" onClick={() => setOpen(new Set())}>⊟ {t('collapseAll')}</button>
          </>
        )}
        <span className="ml-auto flex items-center gap-2">
          <MoreMenu
            aItems={[
              bCanWrite && { sKey: 'link', sLabel: t('linkOld'), sIcon: 'link', onClick: () => setSheet({ type: 'link', node: null }), bDisabled: !aFlat.length },
              !bDemo && { sKey: 'exp', sLabel: t('exportExcel'), sIcon: 'download', onClick: exportXlsx, bDisabled: !aFlat.length, bSep: bCanWrite },
              bCanWrite && { sKey: 'imp', sLabel: t('importExcel'), sIcon: 'upload', onClick: () => setSheet({ type: 'import' }) },
            ]}
          />
          {bCanWrite && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setSheet({ type: 'add', vNew: { kind: 'POS', parentId: null } })}>
              + {t('addPos')}
            </button>
          )}
        </span>
      </div>

      {(() => {
        const vH = {
          onAdd: (v) => setSheet(v.Kind === 'GROUP' ? { type: 'add', vNew: { kind: 'ITEM', parentId: v.ItemId } } : { type: 'addChild', node: v }),
          onEdit: (v) => setSheet({ type: 'edit', node: v }),
          onPay: openPay,
          onLink: (v) => setSheet({ type: 'link', node: v }),
          onTerms: (v) => setSheet({ type: 'terms', node: v }),
          onMatch: matchKids,
          onChanged: load,
        }
        if (sView === 'table') return <ItemTable vData={vData} aShaped={aShaped} vF={vF} bPhone={bPhone} iFocus={iFocus} {...vH} />
        if (bPhone || sView === 'cards') return <ItemCards key={vData.GoalId} bWide={!bPhone} aFocusIds={aFocusIds} vData={vData} aNodes={aShaped} vF={vF} {...vH} />
        return <ItemTree vData={vData} aNodes={aShaped} aFocusIds={aFocusIds} vOpen={vOpen} bForceOpen={bFilter} toggle={toggle} {...vH} />
      })()}
      <Note className="text-xs text-muted">{t('budgetColumnsHint')}</Note>
      </>
      )}

      {vSheet?.type === 'add' && <ItemForm vData={vData} vNew={vSheet.vNew} aFlat={aFlat} onClose={() => setSheet(null)} onSaved={done} />}
      {vSheet?.type === 'edit' && <ItemForm vData={vData} vNode={vSheet.node} aFlat={aFlat} onClose={() => setSheet(null)} onSaved={done} />}
      {vSheet?.type === 'addChild' && (
        <ChildKindSheet
          vNode={vSheet.node}
          onPick={(sKind) => setSheet({ type: 'add', vNew: { kind: sKind, parentId: vSheet.node.ItemId } })}
          onClose={() => setSheet(null)}
        />
      )}
      {vSheet?.type === 'terms' && <TermsForm v={vSheet.node} vData={vData} onClose={() => setSheet(null)} onSaved={done} />}
      {vSheet?.type === 'event' && <EventSheet vData={vData} onClose={() => setSheet(null)} onSaved={done} />}
      {vSheet?.type === 'import' && <ImportSheet vData={vData} onClose={() => setSheet(null)} onDone={done} />}
      {vSheet?.type === 'link' && (
        <LinkSheet vData={vData} aFlat={aFlat} iTarget={vSheet.node?.ItemId} onClose={() => setSheet(null)} onSaved={done} />
      )}
      {vSheet?.type === 'pay' && vOptions && (
        <Sheet sTitle={`${t('recordPayment')} · ${vSheet.node.Name}`} onClose={() => setSheet(null)} sWidth="sm:max-w-xl" bStatic>
          <TransactionForm
            vOptions={vOptions}
            vPreset={{ goalId: vData.GoalId, itemId: vSheet.node.ItemId, markDone: vSheet.node.Kind === 'ITEM', amount: vSheet.nAmount != null ? Math.round(vSheet.nAmount) : Math.round(Math.max(0, vSheet.node.PerPerson?.find((p) => p.UserId === vData.People.find((x) => x.IsMe)?.UserId)?.Remaining ?? vSheet.node.Remaining)) || '', note: vSheet.sNote || vSheet.node.Name }}
            onSaved={done}
            onCancel={() => setSheet(null)}
          />
        </Sheet>
      )}
      {confirmNode}
    </div>
  )
}

// Hari-H di bawah nama goal: "Hari-H Sab, 29 Mei 2027 · H-154 · ubah" / "+ Hari-H" (membuka tab Persiapan)
function EventLine({ vData, onEdit }) {
  const bEdit = vData.CanEdit && vData.Status !== 'CANCELLED'
  if (!vData.EventDate)
    return bEdit ? (
      <button type="button" className="mt-1 cursor-pointer text-xs text-link hover:underline" onClick={onEdit} title={t('eventDateHint')}>
        + {t('eventSet')}
      </button>
    ) : null
  const nDays = Math.round((Date.parse(`${vData.EventDate}T00:00:00Z`) - Date.parse(`${vData.Today}T00:00:00Z`)) / 86400000)
  return (
    <p className="mt-1 text-sm text-muted">
      {t('eventDay')} <b className="text-heading">{fmtDate(vData.EventDate, true)}</b>
      {' · '}
      <b className={nDays >= 0 ? 'text-link' : 'text-muted'}>{nDays > 0 ? `H-${nDays}` : nDays === 0 ? t('eventToday') : t('eventPassed')}</b>
      {bEdit && (
        <button type="button" className="ml-2 cursor-pointer text-xs text-link hover:underline" onClick={onEdit}>{t('edit')}</button>
      )}
    </p>
  )
}

function EventSheet({ vData, onClose, onSaved }) {
  const toast = useToast()
  const [sDate, setDate] = useState(vData.EventDate || '')
  const [bBusy, setBusy] = useState(false)
  async function save(sVal) {
    setBusy(true)
    try {
      await apiFetch(`/goals/${vData.GoalId}/event`, { sMethod: 'PUT', vBody: { eventDate: sVal || null } })
      toast.success(t('saved'))
      onSaved()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }
  return (
    <Sheet sTitle={t('eventDateOptional')} onClose={onClose} sWidth="sm:max-w-sm">
      <div className="space-y-3">
        <FormField sLabel={t('eventDay')} type="date" value={sDate} min={vData.EventDate ? undefined : vData.Today} onChange={(e) => setDate(e.target.value)} sHint={t('eventDateHint')} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={bBusy || !sDate} onClick={() => save(sDate)}>{t('save')}</button>
          <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          {vData.EventDate && (
            <button type="button" className="btn ml-auto text-danger" disabled={bBusy} onClick={() => save(null)}>{t('eventClear')}</button>
          )}
        </div>
      </div>
    </Sheet>
  )
}

function ChildKindSheet({ vNode, onPick, onClose }) {
  return (
    <Sheet sTitle={`${t('addInto')} ${vNode.Name}`} onClose={onClose} sWidth="sm:max-w-sm">
      <div className="space-y-2">
        <button type="button" className="btn w-full justify-start" onClick={() => onPick('ITEM')}>
          {t('kindItem')} <span className="ml-2 text-xs text-muted">{t('kindItemHint')}</span>
        </button>
        <button type="button" className="btn w-full justify-start" onClick={() => onPick('GROUP')}>
          {t('kindGroup')} <span className="ml-2 text-xs text-muted">{t('kindGroupHint')}</span>
        </button>
      </div>
    </Sheet>
  )
}
