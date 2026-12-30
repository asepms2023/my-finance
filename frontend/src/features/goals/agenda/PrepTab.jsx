// =========================
// TAB PERSIAPAN (goal yang punya Hari-H)
// Ringkasan (agenda · terlambat · 7 hari ke depan · selesai bulan ini) + cari / filter
// + tampilan Daftar / Timeline / Tabel (laptop & HP), diingat per perangkat.
// =========================
import { useDemo } from '../../../shared/demo.js'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import useFocusTarget from '../../../shared/useFocusTarget.js'
import { apiDownload, apiFetch } from '../../../shared/api.service.js'
import FilterBar from '../../../shared/FilterBar.jsx'
import Segmented from '../../../shared/Segmented.jsx'
import { fmtDate } from '../../../shared/dates.js'
import { formatRp } from '../../../shared/money.js'
import { useToast } from '../../../shared/Toast.jsx'
import { useSticky } from '../../../shared/sticky.js'
import { t } from '../../../i18n/index.js'
import ImportSheet from '../detail/ImportSheet.jsx'
import AgendaForm from './AgendaForm.jsx'
import AgendaList from './AgendaList.jsx'
import AgendaTable from './AgendaTable.jsx'
import MoreMenu from '../../../shared/MoreMenu.jsx'
import AgendaTimeline from './AgendaTimeline.jsx'
import { aSTATUS_OPTS, dayMonth, filterAgenda, monthKey, monthName, payLink, summarize } from './agendaModel.js'
import { aAGENDA_FIELDS, aAGENDA_SINGLE, guessAgendaField } from './agendaWords.js'
import { Note } from '../../../shared/Explain.jsx'

const vF0 = { sText: '', aStatus: [], aPic: [], aMonth: [], aKind: [] }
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

const vAGENDA_IMPORT = {
  sBase: 'agenda/import',
  aFields: aAGENDA_FIELDS,
  aSingle: aAGENDA_SINGLE,
  guess: guessAgendaField,
  sFieldPrefix: 'agF_',
  bPos: false,
  bSplit: false,
  sTitle: 'agImpTitle',
  aRules: ['agImpRule1', 'agImpRule2', 'agImpRule3'],
  sMapHint: 'agImpMapHint',
  sCheckHint: 'agImpCheckHint',
  hasName: (aMap) => aMap.includes('title'),
  sNeedName: 'agImpNeedTitle',
  aCols: ['impResult', 'agTitle', 'agTarget', 'agStart', 'agPic', 'status', 'note', 'impNote'],
  aRight: [],
  cells: (r, vData) => [
    <span key="t" className="font-medium text-ink">{r.Title || '—'}</span>,
    r.Target ? dayMonth(r.Target) : '–',
    r.Start ? dayMonth(r.Start) : '–',
    r.Pic === 'BOTH' ? t('agBoth') : r.Pic ? vData.People.find((p) => `u${p.UserId}` === r.Pic)?.Name || r.Pic : '–',
    r.Done == null ? '–' : r.Done ? t('agDone') : t('agOpenAll'),
    r.Note || '–',
  ],
}

function Card({ sTitle, sValue, sTone, children }) {
  return (
    <div className="card min-w-0 flex-1 basis-36 px-4 py-3">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{sTitle}</p>
      <p className={`mt-1 text-base font-bold tabular-nums sm:text-lg ${sTone || 'text-heading'}`}>{sValue}</p>
      <div className="truncate text-xs text-muted">{children}</div>
    </div>
  )
}

export default function PrepTab({ vGoal, vList, vSetor, aFlat, bPhone, onReload }) {
  const bDemo = useDemo()
  const toast = useToast()
  const navigate = useNavigate()
  const [vF, setF] = useSticky(`agenda.${vGoal.GoalId}.filter`, vF0)
  const sViewKey = bPhone ? 'myf.agendaView.phone' : 'myf.agendaView.desk'
  const [vViews, setViews] = useState(() => ({
    'myf.agendaView.phone': readView('myf.agendaView.phone', 'list'),
    'myf.agendaView.desk': readView('myf.agendaView.desk', 'list'),
  }))
  let sView = vViews[sViewKey]
  const setView = (s) => (saveView(sViewKey, s), setViews((o) => ({ ...o, [sViewKey]: s })))
  const [vSheet, setSheet] = useState(null) // {type:'add'|'edit'|'import', a}
  // dibuka dari item di Anggaran: ?focus=agenda-a<id> -> filter dikosongkan supaya barisnya terlihat, lalu disorot
  const [vParams] = useSearchParams()
  const sFocus = (vParams.get('focus') || '').startsWith('agenda-') ? vParams.get('focus') : ''
  const sNonce = vParams.get('n') || ''
  useEffect(() => {
    if (sFocus) setF(vF0)
  }, [sFocus, sNonce]) // eslint-disable-line react-hooks/exhaustive-deps
  useFocusTarget(Boolean(vList) && Boolean(sFocus))

  // baris Bayar di periode yang dananya kurang (tab Setoran) diberi tanda "dana kurang"
  const aItems = useMemo(() => {
    const vShort = new Set((vSetor?.Rows || []).filter((r) => r.Running < 0).flatMap((r) => r.Items.map((i) => i.Key)))
    return (vList?.Items || []).map((a) => (a.Kind === 'PAY' && vShort.has(a.Key) ? { ...a, Short: true } : a))
  }, [vList, vSetor])
  const aShown = useMemo(() => filterAgenda(aItems, vF), [aItems, vF])
  const S = useMemo(() => summarize(aItems, vList?.Today || ''), [aItems, vList])
  const bEdit = vGoal.CanEdit && vGoal.Status !== 'CANCELLED'

  if (!vList) return <p className="text-sm text-muted">{t('loading')}</p>

  async function toggle(a) {
    if (a.Kind === 'PAY') return
    const bDone = a.Status !== 'DONE'
    try {
      await apiFetch(`/goals/agenda/${a.AgendaId}/done`, { sMethod: 'POST', vBody: { done: bDone } })
      toast.success(bDone ? t('agMarkedDone', { title: a.Title }) : t('agReopened'))
      onReload()
    } catch (e) {
      toast.error(e.message)
    }
  }
  async function exportXlsx() {
    try {
      const sName = await apiDownload(`/goals/${vGoal.GoalId}/agenda/export`, 'persiapan.xlsx')
      toast.success(t('downloadedName', { name: sName }))
    } catch (e) {
      toast.error(e.message)
    }
  }
  const done = () => {
    setSheet(null)
    onReload()
  }
  // baris Bayar: buka item-nya di tab Anggaran (jadwal & pembayaran diatur di sana)
  const open = (a) => (a.Kind === 'PAY' ? navigate(payLink(vList, a)) : bEdit ? setSheet({ type: 'edit', a }) : null)
  const aMonths = [...new Set(aItems.map((a) => monthKey(a.Target)))]
  const aPicOpts = [
    ...vList.People.map((p) => [p.Key, p.Name]),
    ...(vList.People.length > 1 ? [['BOTH', t('agBoth')]] : []),
    ['none', t('agNoPic')],
  ].filter(([k]) => aItems.some((a) => (a.Pic || 'none') === k))

  const W = vSetor?.Warning
  return (
    <div className="space-y-4">
      {W && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
            {W.Item
              ? t(W.Date ? 'stWarnItem' : 'stWarnItemUndated', { item: W.Item, amount: formatRp(W.Amount), date: W.Date ? fmtDate(W.Date) : W.Label, period: W.Label, funds: formatRp(W.Funds), short: formatRp(W.Short) })
              : t('stWarnPlain', { period: W.Label, short: formatRp(W.Short) })}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => navigate(`/savings/${vGoal.GoalId}?tab=setoran&n=${Date.now()}`)}>{t('stOpenTab')}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Card sTitle={t('agCardTotal')} sValue={S.nTotal}>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
            <div className="h-full rounded-full bg-accent" style={{ width: `${S.nTotal ? (S.nDone / S.nTotal) * 100 : 0}%` }} />
          </div>
          <p className="mt-1">{t('agDoneOfTotal', { done: S.nDone, left: S.nTotal - S.nDone })}</p>
        </Card>
        <Card sTitle={t('agLate')} sValue={S.aLate.length} sTone={S.aLate.length ? 'text-danger' : ''}>
          {S.aLate.length ? `${S.aLate[0].Title} (${dayMonth(S.aLate[0].Target)})` : t('agNoneLate')}
        </Card>
        <Card sTitle={t('agNext7')} sValue={S.aNext.length}>
          {S.aNext.length ? S.aNext.map((a) => a.Title).join(' · ') : t('agNothingNext')}
        </Card>
        <Card sTitle={t('agDoneThisMonth')} sValue={`${S.nMonthDone} / ${S.nMonth}`}>
          {monthName(monthKey(vList.Today))}
        </Card>
      </div>

      <FilterBar
        sText={vF.sText}
        onText={(s) => setF((o) => ({ ...o, sText: s }))}
        sPlaceholder={t('agSearch')}
        aSelects={[
          { sKey: 'status', sLabel: t('status'), aValue: vF.aStatus, onChange: (a) => setF((o) => ({ ...o, aStatus: a })), aOptions: aSTATUS_OPTS.map(([k, s]) => [k, t(s)]) },
          { sKey: 'pic', sLabel: t('agPic'), aValue: vF.aPic, onChange: (a) => setF((o) => ({ ...o, aPic: a })), aOptions: aPicOpts },
          ...(aItems.some((a) => a.Kind === 'PAY')
            ? [{ sKey: 'kind', sLabel: t('agKind'), aValue: vF.aKind || [], onChange: (a) => setF((o) => ({ ...o, aKind: a })), aOptions: [['AGENDA', t('agKindAgenda')], ['PAY', t('agPayTag')]] }]
            : []),
          { sKey: 'month', sLabel: t('agMonth'), aValue: vF.aMonth, onChange: (a) => setF((o) => ({ ...o, aMonth: a })), aOptions: aMonths.map((k) => [k, monthName(k)]) },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          sLabel={t('viewAs')}
          sValue={sView}
          onChange={setView}
          aOptions={[['list', t('agViewList')], ['timeline', t('agViewTimeline')], ['table', t('viewTable')]]}
        />
        <span className="ml-auto flex items-center gap-2">
          <MoreMenu
            aItems={[
              { sKey: 'exp', sLabel: bDemo ? `${t('exportExcel')} · 🔒 ${t('demoLocked')}` : t('exportExcel'), sIcon: 'download', onClick: exportXlsx, bDisabled: bDemo || !aItems.length },
              bEdit && { sKey: 'imp', sLabel: bDemo ? `${t('importExcel')} · 🔒 ${t('demoLocked')}` : t('importExcel'), sIcon: 'upload', onClick: () => setSheet({ type: 'import' }), bDisabled: bDemo },
            ]}
          />
          {bEdit && <button type="button" className="btn btn-primary btn-sm" onClick={() => setSheet({ type: 'add' })}>+ {t('agAddShort')}</button>}
        </span>
      </div>

      {sView === 'timeline' ? (
        <AgendaTimeline vList={vList} aItems={aShown} onOpen={open} bPhone={bPhone} sFocus={sFocus ? `${sFocus}|${sNonce}` : ''} />
      ) : sView === 'table' ? (
        <AgendaTable vList={{ ...vList, CanEdit: bEdit }} aItems={aShown} onOpen={open} onToggle={toggle} sTblKey={`agenda.${vGoal.GoalId}.tbl`} />
      ) : (
        <AgendaList vList={{ ...vList, CanEdit: bEdit }} aItems={aShown} bPhone={bPhone} onOpen={open} onToggle={toggle} />
      )}
      <Note className="text-xs text-muted">{t('agFootHint')}</Note>

      {(vSheet?.type === 'add' || vSheet?.type === 'edit') && (
        <AgendaForm vList={vList} aFlat={aFlat} vAgenda={vSheet.a} onClose={() => setSheet(null)} onSaved={done} />
      )}
      {vSheet?.type === 'import' && <ImportSheet vData={vGoal} vCfg={vAGENDA_IMPORT} onClose={() => setSheet(null)} onDone={done} />}
    </div>
  )
}
