// =========================
// TAB SETORAN: rencana dana per periode vs termin & kebutuhan yang jatuh tempo
// - Ringkasan: masih harus dibayar · total rencana dana · termin berikutnya (H-n)
// - Peringatan merah: kekurangan terdekat (+ Isi saran otomatis / Atur ulang jadwal termin)
// - Peringatan kuning: item belum punya tanggal (dihitung di periode Hari-H)
// - Tabel standar (judul aksen & menempel, filter status); tampil 12 periode, lebih banyak / sedikit per 12
// - Jatuh tempo ringkas (jumlah + 2 terbesar), rincian lengkap lewat "Lihat detail"
// - HP: satu kartu per periode
// Yang diisi hanya Rencana dana (+ catatan); lainnya dihitung dari Anggaran & Persiapan.
// =========================
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import FilterBar from '../../../shared/FilterBar.jsx'
import { useColTable } from '../../../shared/table/useColTable.jsx'
import { Calc, InfoIcon } from '../../../shared/Explain.jsx'
import MoneyInput from '../../../shared/MoneyInput.jsx'
import { apiFetch } from '../../../shared/api.service.js'
import { fmtDate } from '../../../shared/dates.js'
import { formatRp } from '../../../shared/money.js'
import { useToast } from '../../../shared/Toast.jsx'
import { sLOCALE, t, useLang } from '../../../i18n/index.js'
import { Note } from '../../../shared/Explain.jsx'

const vSRC = { TERM: 'stSrcTerm', AGENDA: 'stSrcAgenda', NODATE: 'stSrcNoDate', UNALLOC: 'stSrcUnalloc' }

function Card({ sTitle, sValue, sTone = '', children }) {
  return (
    <div className="card min-w-0 flex-1 basis-48 px-4 py-3">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{sTitle}</p>
      <p className={`mt-1 text-base font-bold tabular-nums sm:text-lg ${sTone || 'text-heading'}`}>{sValue}</p>
      <div className="text-xs text-muted">{children}</div>
    </div>
  )
}

const nPAGE = 12
const dm = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString(sLOCALE, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const kindLabel = (r) => (r.Kind === 'current' ? t('stCurrent') : r.Kind === 'event' ? t('eventDay') : t('stUpcoming'))

// nama item = tautan ke item itu di tab Anggaran (pindah tab, jalur dibuka, baris disorot)
function ItemLink({ i, onGo }) {
  return (
    <button
      type="button"
      onClick={() => onGo(i.ItemId)}
      title={i.Path}
      className={`cursor-pointer text-left underline decoration-dotted underline-offset-2 hover:decoration-solid ${i.Late ? 'font-semibold text-danger' : 'text-link'}`}
    >
      {i.Name}
    </button>
  )
}

function DueItems({ aItems, onGo }) {
  return (
    <ul className="space-y-0.5">
      {aItems.map((i) => (
        <li key={i.Key} className="leading-snug">
          <ItemLink i={i} onGo={onGo} />{' '}
          <span className="tabular-nums">{formatRp(i.Amount)}</span>
          <span className="ml-1 text-[11px] text-muted">
            {i.Date ? `${fmtDate(i.Date)} · ` : ''}
            {i.Late ? t('stLateMoved') : t(vSRC[i.Source])}
          </span>
        </li>
      ))}
    </ul>
  )
}

// ringkas: jumlah item + total, 2 terbesar; "Lihat detail" membuka semuanya
function DueList({ r, bOpen, onToggle, onGo }) {
  if (!r.Items.length) return <span className="text-faint">—</span>
  const aTop = [...r.Items].sort((a, b) => b.Amount - a.Amount).slice(0, 2)
  const bMore = r.Items.length > 2
  const nLate = r.Items.filter((i) => i.Late).length
  return (
    <div>
      <p className="font-semibold text-body">
        {t('stDueCount', { n: r.Items.length, v1: formatRp(r.Due) })}
        {nLate > 0 && <span className="ml-1 text-danger">· {t('stLateN', { n: nLate })}</span>}
      </p>
      {bOpen || !bMore ? (
        <DueItems aItems={r.Items} onGo={onGo} />
      ) : (
        <p className="text-muted">
          {aTop.map((i) => (
            <span key={i.Key}>
              <ItemLink i={i} onGo={onGo} /> {formatRp(i.Amount)} ·{' '}
            </span>
          ))}
          {t('stAndMore', { n: r.Items.length - 2 })}
        </p>
      )}
      {bMore && (
        <button type="button" className="mt-0.5 cursor-pointer font-semibold text-link hover:underline" onClick={onToggle} aria-expanded={bOpen}>
          {bOpen ? t('stHideDetail') : t('stSeeDetail', { n: r.Items.length })}
        </button>
      )}
    </div>
  )
}

function Status({ r }) {
  if (r.Running < 0) return <span className="font-semibold text-danger">{t('stShort', { v1: formatRp(-r.Running) })}</span>
  return <span className="text-success">{t('stSafe')}</span>
}

// ⓘ Sisa berjalan: penjelasan + contoh hitungan dari periode pertama yang punya jatuh tempo
function RunTip({ aRows }) {
  const i = Math.max(0, aRows.findIndex((r) => Number(r.Due) > 0))
  const r = aRows[i]
  if (!r) return null
  const nPrev = i === 0 ? Number(r.Start ?? 0) : Number(aRows[i - 1].Running)
  return (
    <InfoIcon sTitle={t('stRunning')}>
      <Calc
        sMeaning={t('stRunMeaning')}
        sNote={t('stFormula')}
        aRows={[
          { sLabel: i === 0 ? t('stRunStart') : t('stRunPrev', { period: aRows[i - 1].Label }), nValue: nPrev },
          { sSign: '+', sLabel: t('stRunPlan', { period: r.Label }), nValue: Number(r.Funds) - nPrev },
          { sLabel: t('stFunds'), nValue: r.Funds },
          { sSign: '−', sLabel: t('stRunDue', { period: r.Label }), nValue: r.Due },
        ]}
        vTotal={{ sLabel: `${t('stRunning')} · ${r.Label}`, nValue: r.Running, bWarn: Number(r.Running) < 0 }}
        aUsed={[{ sLabel: t('stRunUsed') }]}
      />
    </InfoIcon>
  )
}

export default function SetoranTab({ vS, bPhone, onSaved, onTerms }) {
  const toast = useToast()
  const navigate = useNavigate()
  const goItem = (iId) => navigate(`/savings/${vS.GoalId}?focus=item-${iId}&n=${Date.now()}`)
  const [vDraft, setDraft] = useState({}) // periode -> { amount, note } yang belum disimpan
  const [bBusy, setBusy] = useState(false)
  const [vF, setFRaw] = useState({ sText: '', aStatus: [] })
  const setF = (fn) => (setFRaw(fn), setPage(0), setMore(0)) // filter berubah: kembali ke halaman pertama
  const bEdit = vS.CanEdit
  const bDirty = Object.keys(vDraft).length > 0
  const aFiltered = useMemo(
    () =>
      vS.Rows.filter(
        (r) =>
          (!vF.aStatus.length || vF.aStatus.includes(r.Running < 0 ? 'short' : 'safe')) &&
          (!vF.sText || `${r.Label} ${r.Note} ${r.Items.map((i) => i.Name).join(' ')}`.toLowerCase().includes(vF.sText.toLowerCase())),
      ),
    [vS, vF],
  )
  // judul kolom bersama (laptop): urutkan Periode / Dana / Sisa berjalan, filter Status
  const sLang = useLang() // judul kolom ikut berganti bahasa tanpa memuat ulang
  const aColDefs = useMemo(
    () => [
      { sKey: 'period', sLabel: t('period'), sKind: null, sSort: 'date', get: (r) => r.Period },
      { sKey: 'funds', sLabel: t('stFunds'), sKind: null, bNum: true, bRight: true, get: (r) => Number(r.Funds) },
      { sKey: 'running', sLabel: t('stRunning'), sKind: null, bNum: true, bRight: true, get: (r) => Number(r.Running) },
      { sKey: 'status', sLabel: t('status'), sKind: 'list', get: (r) => (r.Running < 0 ? 'short' : 'safe'), fmt: (x) => (x === 'short' ? t('stShortOpt') : t('stSafe')) },
    ],
    [sLang], // eslint-disable-line react-hooks/exhaustive-deps -- teks t() ikut bahasa aktif
  )
  const { aOut: aRows, head, chips } = useColTable(aFiltered, aColDefs, `setoran.${vS.GoalId}`)
  // 12 periode per halaman (satu tahun); Lebih banyak / Lebih sedikit ±12; Sebelumnya / Berikutnya per 12
  const [nPage, setPage] = useState(0)
  const [nMore, setMore] = useState(0)
  const [vOpen, setOpen] = useState({}) // periode -> rincian jatuh tempo terbuka
  const nPages = Math.max(1, Math.ceil(aRows.length / nPAGE))
  const nCur = Math.min(nPage, nPages - 1)
  const nFrom = nCur * nPAGE
  const nTo = Math.min(aRows.length, nFrom + nPAGE + nMore)
  const aPage = aRows.slice(nFrom, nTo)
  const nLeft = aRows.length - nTo
  const go = (n) => (setPage(n), setMore(0))
  const toggleDue = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }))
  const footer =
    aRows.length > 0 ? (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-2 text-xs">
        {nLeft > 0 && (
          <button type="button" className="font-semibold text-link hover:underline" onClick={() => setMore(nMore + nPAGE)}>
            {t('showMoreN', { n: Math.min(nPAGE, nLeft) })}
          </button>
        )}
        {nMore > 0 && (
          <button type="button" className="font-semibold text-link hover:underline" onClick={() => setMore(Math.max(0, nMore - nPAGE))}>
            {t('showLess')}
          </button>
        )}
        <div className="ml-auto flex items-center gap-1 text-muted">
          <button type="button" onClick={() => go(nCur - 1)} disabled={nCur === 0} aria-label={t('previous')} className="btn btn-sm">‹</button>
          <span className="px-1 tabular-nums">
            {nFrom + 1}–{nTo} {t('of')} {aRows.length}
          </span>
          <button type="button" onClick={() => go(nCur + 1)} disabled={nTo >= aRows.length} aria-label={t('next')} className="btn btn-sm">›</button>
        </div>
      </div>
    ) : null

  const val = (r, k) => (vDraft[r.Period]?.[k] !== undefined ? vDraft[r.Period][k] : k === 'amount' ? (r.Plan == null ? '' : String(r.Plan)) : r.Note || '')
  const setVal = (r, k, v) =>
    setDraft((o) => ({ ...o, [r.Period]: { amount: val(r, 'amount'), note: val(r, 'note'), ...o[r.Period], [k]: v } }))
  const fillSuggest = () => {
    const vN = { ...vDraft }
    for (const r of vS.Rows) if (r.Plan == null && !vDraft[r.Period] && r.Suggest != null) vN[r.Period] = { amount: String(r.Suggest), note: '' }
    setDraft(vN)
  }
  async function save() {
    setBusy(true)
    try {
      await apiFetch(`/goals/${vS.GoalId}/setoran`, {
        sMethod: 'PUT',
        vBody: { rows: Object.entries(vDraft).map(([period, v]) => ({ period, amount: v.amount === '' ? null : v.amount, note: v.note })) },
      })
      toast.success(t('stSaved'))
      setDraft({})
      onSaved()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const W = vS.Warning
  const bHasEmpty = vS.Rows.some((r) => r.Plan == null && r.Suggest != null && !vDraft[r.Period])
  const nPlanned = vS.Rows.reduce((s, r) => s + (Number(val(r, 'amount')) || 0), 0)
  const bShortEnd = vS.Final < 0
  const aParts = vS.Shares || []

  function planCell(r) {
    if (!bEdit) return <span className="tabular-nums">{r.Plan == null ? '—' : formatRp(r.Plan)}</span>
    return (
      <div className="space-y-1">
        <MoneyInput sValue={val(r, 'amount')} onChange={(v) => setVal(r, 'amount', v)} placeholder={t('stEmptyPh')} aria-label={t('stPlanFor', { v1: r.Label })} />
        <input
          type="text"
          maxLength={60}
          value={val(r, 'note')}
          onChange={(e) => setVal(r, 'note', e.target.value)}
          placeholder={t('stNotePh')}
          aria-label={t('stNoteFor', { v1: r.Label })}
          className="input input-sm w-full text-xs"
        />
        {r.Plan == null && r.Suggest != null && !vDraft[r.Period] && (
          <button type="button" className="block cursor-pointer text-[11px] font-semibold text-link hover:underline" onClick={() => setVal(r, 'amount', String(r.Suggest))}>
            {t('stUseSuggest', { v1: formatRp(r.Suggest) })}
          </button>
        )}
        {aParts.length > 1 && Number(val(r, 'amount')) > 0 && (
          <span className="block text-[11px] text-muted">
            {aParts.map((p) => `${p.Name} ${formatRp(Math.round((Number(val(r, 'amount')) * p.Pct) / 100))}`).join(' · ')}
          </span>
        )}
      </div>
    )
  }
  const fundsNote = (r) =>
    r.Kind === 'current' ? t('stFundsCurrent', { bal: formatRp(r.Start), done: formatRp(r.Done) }) : t('stFundsCarry')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Card sTitle={t('stLeft')} sValue={formatRp(vS.Left)}>
          {t('stLeftSub', { v1: formatRp(vS.Scheduled), v2: formatRp(vS.NoDate.Amount) })}
        </Card>
        <Card sTitle={t('stPlanned')} sValue={formatRp(nPlanned)} sTone={bShortEnd ? 'text-danger' : ''}>
          {bShortEnd ? t('stShortEnd', { v1: formatRp(-vS.Final) }) : t('stEnoughEnd')}
        </Card>
        <Card sTitle={t('stNext')} sValue={vS.Next ? `${fmtDate(vS.Next.Date)} (H-${vS.Next.DaysLeft})` : '—'}>
          {vS.Next ? `${vS.Next.Name} ${formatRp(vS.Next.Amount)}` : t('stNoTerms')}
          {vS.Late.Count > 0 && (
            <span className="mt-0.5 block font-semibold text-danger">{t('stLateCard', { n: vS.Late.Count, v1: formatRp(vS.Late.Amount), names: vS.Late.Names.join(', ') })}</span>
          )}
        </Card>
      </div>

      {W && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          <p className="min-w-0 basis-full sm:flex-1 sm:basis-0">
            {W.Item
              ? t(W.Date ? 'stWarnItem' : 'stWarnItemUndated', { item: W.Item, amount: formatRp(W.Amount), date: W.Date ? fmtDate(W.Date) : W.Label, period: W.Label, funds: formatRp(W.Funds), short: formatRp(W.Short) })
              : t('stWarnPlain', { period: W.Label, short: formatRp(W.Short) })}
          </p>
          {bEdit && bHasEmpty && (
            <button type="button" className="btn btn-sm" onClick={fillSuggest}>{t('stFill')}</button>
          )}
          {bEdit && W.Source === 'TERM' && W.ItemId && (
            <button type="button" className="btn btn-sm" onClick={() => onTerms(W.ItemId)}>{t('stReschedule')}</button>
          )}
        </div>
      )}
      {vS.NoDate.Count > 0 && (
        <details className={`rounded-xl border px-4 py-2.5 text-sm ${vS.EndKind === 'none' ? 'border-line bg-sunken text-body' : 'border-warning/30 bg-warning-soft text-warning'}`}>
          <summary className="cursor-pointer">
            {vS.EndKind === 'none'
              ? t('stNoDateNone', { n: vS.NoDate.Count, v1: formatRp(vS.NoDate.Amount) })
              : t(vS.EndKind === 'deadline' ? 'stNoDateDeadline' : 'stNoDateWarn', { n: vS.NoDate.Count, v1: formatRp(vS.NoDate.Amount), period: vS.Rows.at(-1)?.Label })}
          </summary>
          <ul className="mt-1.5 space-y-0.5 text-xs">
            {vS.NoDate.Items.map((i) => (
              <li key={`${i.ItemId}${i.Source}`}>
                {i.Name} · {formatRp(i.Amount)} {i.Source === 'UNALLOC' ? `(${t('stSrcUnalloc')})` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      <section className="card p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="card-title">{t('stTitle')}</h3>
          <span className="text-xs text-muted">{t('stTitleSub')}</span>
          {bEdit && (
            <span className="ml-auto flex gap-2">
              {bHasEmpty && <button type="button" className="btn btn-sm" onClick={fillSuggest}>{t('stFill')}</button>}
              {bDirty && <button type="button" className="btn btn-sm" onClick={() => setDraft({})}>{t('cancel')}</button>}
              <button type="button" className="btn btn-sm btn-primary" disabled={!bDirty || bBusy} onClick={save}>
                {bBusy ? t('saving') : t('stSave')}
              </button>
            </span>
          )}
        </div>
        <FilterBar
          sText={vF.sText}
          onText={(s) => setF((o) => ({ ...o, sText: s }))}
          sPlaceholder={t('stSearch')}
          aSelects={[{ sKey: 'status', sLabel: t('status'), aValue: vF.aStatus, onChange: (a) => setF((o) => ({ ...o, aStatus: a })), aOptions: [['short', t('stShortOpt')], ['safe', t('stSafe')]] }]}
          nShown={aRows.length}
          nTotal={vS.Rows.length}
        />
        {!bPhone && chips}

        {bPhone ? (
          <ul className="mt-3 space-y-3">
            {aPage.map((r) => (
              <li key={r.Period} className={`rounded-xl border border-t-4 border-line px-3 py-2.5 ${r.Running < 0 ? 'border-t-danger' : 'border-t-accent'}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-heading">{r.Label} <span className="text-[11px] font-normal text-muted">{dm(r.From)} – {dm(r.To)}</span></span>
                  <span className="text-[11px] text-muted">{kindLabel(r)}</span>
                </div>
                <div className="mt-2">{planCell(r)}</div>
                <div className="mt-2 text-xs">
                  <p className="mb-0.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{t('stDue')}</p>
                  <DueList r={r} bOpen={vOpen[r.Period]} onToggle={() => toggleDue(r.Period)} onGo={goItem} />
                </div>
                <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2 text-sm">
                  <span className="text-xs text-muted">
                    {t('stRunning')}
                    <RunTip aRows={vS.Rows} />
                  </span>
                  <span className={`font-bold tabular-nums ${r.Running < 0 ? 'text-danger' : 'text-heading'}`}>{formatRp(r.Running)}</span>
                </div>
                <p className="text-right text-xs"><Status r={r} /></p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="tbl-scroll mt-3 rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="thead-acc text-xs">
                <tr>
                  <th className="px-3 py-2 text-left">{head('period')}</th>
                  <th className="w-56 px-3 py-2 text-left">{t('stPlanCol')}</th>
                  <th className="px-3 py-2 text-left">{t('stDue')}</th>
                  <th className="px-3 py-2 text-right">{head('funds')}</th>
                  <th className="px-3 py-2 text-right">
                    {head('running')}
                    <RunTip aRows={vS.Rows} />
                  </th>
                  <th className="px-3 py-2 text-left">{head('status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {aPage.map((r) => (
                  <tr key={r.Period} className={`align-top ${r.Running < 0 ? 'bg-danger-soft/40' : ''}`}>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="font-bold text-heading">{r.Label}</span>
                      <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${r.Kind === 'event' ? 'bg-success-soft text-success' : r.Kind === 'current' ? 'bg-accent-soft text-link' : 'bg-sunken text-muted'}`}>
                        {kindLabel(r)}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-muted">{dm(r.From)} – {dm(r.To)}</span>
                    </td>
                    <td className="px-3 py-2.5">{planCell(r)}</td>
                    <td className="px-3 py-2.5 text-xs">
                      <DueList r={r} bOpen={vOpen[r.Period]} onToggle={() => toggleDue(r.Period)} onGo={goItem} />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatRp(r.Funds)}
                      <span className="block text-[11px] text-muted">{fundsNote(r)}</span>
                    </td>
                    <td className={`px-3 py-2.5 text-right font-bold tabular-nums ${r.Running < 0 ? 'text-danger' : 'text-heading'}`}>{formatRp(r.Running)}</td>
                    <td className="px-3 py-2.5 text-xs"><Status r={r} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {footer}
        <Note sTitle={t('howCalculated')} className="mt-2 text-xs text-muted">{t('stFormula')}</Note>
      </section>
    </div>
  )
}
