// =========================
// TAB DASHBOARD (goal ber-pos): "Persiapan sudah sejauh mana, dan apa yang perlu diperhatikan sekarang?"
// - 4 kartu kesiapan: Hari-H (+ % waktu berjalan), anggaran terbayar (donat), agenda selesai, status dana (Setoran)
// - 30 hari ke depan (+ terlambat), anggaran per pos (progres bayar, melebihi anggaran = merah)
// - Arus dana per periode (kumulatif jatuh tempo vs dana), pembayaran per periode (tabungan goal vs uang bulanan)
// - Per orang. Grafik bisa diperbesar + lihat tabel (standar Overview).
// Semua dihitung dari data tab Anggaran, Persiapan & Setoran yang sudah dimuat (selalu sinkron).
// HP: urutan kartu kesiapan → 30 hari → pos → arus dana → pembayaran → per orang.
// =========================
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../../../shared/Icon.jsx'
import { fmtDate } from '../../../shared/dates.js'
import { initials } from '../../../shared/initials.js'
import { formatRp } from '../../../shared/money.js'
import { t } from '../../../i18n/index.js'
import { payLink } from '../agenda/agendaModel.js'
import { FlowChart, PayChart } from './dashCharts.jsx'
import { flowRows, payRows, posRows, readiness, upcoming } from './dashModel.js'
import { Note } from '../../../shared/Explain.jsx'

const aPERSON = ['#2563eb', '#0d9488']
const nPOS = 6
const nUP = 5

function Kpi({ sTitle, children, sTone = '' }) {
  return (
    <div className={`card min-w-0 px-4 py-3 ${sTone}`}>
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{sTitle}</p>
      {children}
    </div>
  )
}

function Donut({ nPct }) {
  const r = 22
  const c = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 56 56" className="hidden h-14 w-14 shrink-0 -rotate-90 sm:block" aria-hidden="true">
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--c-sunken)" strokeWidth="7" />
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--c-accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(c * nPct) / 100} ${c}`} />
    </svg>
  )
}

const Bar = ({ nPct, sCls = 'bg-accent' }) => (
  <div className="h-1.5 overflow-hidden rounded-full bg-sunken">
    <div className={`h-full rounded-full ${sCls}`} style={{ width: `${Math.min(100, Math.max(0, nPct))}%` }} />
  </div>
)

// kartu grafik: klik untuk memperbesar; layar penuh punya pilihan tabel
function ChartCard({ sTitle, sSub, aRows, Chart, aCols, sEmpty }) {
  const [bOpen, setOpen] = useState(false)
  const [bTable, setTable] = useState(false)
  if (!aRows.length)
    return (
      <section className="card p-4">
        <p className="font-semibold text-heading">{sTitle}</p>
        <p className="mt-2 text-sm text-muted">{sEmpty}</p>
      </section>
    )
  return (
    <>
      <button type="button" onClick={() => (setOpen(true), setTable(false))} className="group card w-full p-4 text-left transition hover:border-line-strong" aria-label={t('openTitleFullScreen', { title: sTitle })}>
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <p className="font-semibold text-heading">{sTitle}</p>
            <p className="text-xs text-muted">{sSub}</p>
          </div>
          <span className="rounded-lg p-1.5 text-faint group-hover:bg-sunken group-hover:text-heading">
            <Icon sName="expand" />
          </span>
        </div>
        <div className="pointer-events-none mt-2 h-56">
          <Chart aRows={aRows} bFull={false} />
        </div>
        <p className="mt-1 text-xs text-faint">{t('tapToZoom')}</p>
      </button>
      {bOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-panel" role="dialog" aria-modal="true" aria-label={sTitle}>
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <div className="flex-1">
              <p className="font-semibold text-heading">{sTitle}</p>
              <p className="text-xs text-muted">{sSub}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="btn" aria-label={t('close')}>
              <Icon sName="close" className="h-4 w-4" />
              {t('close')}
            </button>
          </div>
          <div className="flex px-4 py-2 text-xs">
            <button type="button" onClick={() => setTable(!bTable)} className="ml-auto rounded-full border border-line-strong px-3 py-1.5">
              {bTable ? t('showChart') : t('showTable')}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-2 pb-4 sm:px-6">
            {bTable ? (
              <div className="tbl-scroll mx-2 rounded-xl border border-line">
                <table className="w-full text-sm">
                  <thead className="thead-acc text-xs">
                    <tr>
                      {aCols.map(([k, s, bNum]) => (
                        <th key={k} className={`px-3 py-2 ${bNum ? 'text-right' : 'text-left'}`}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {aRows.map((r) => (
                      <tr key={r.X}>
                        {aCols.map(([k, , bNum]) => (
                          <td key={k} className={`px-3 py-2 ${bNum ? 'text-right tabular-nums' : ''} ${k === 'Short' && r.Short > 0 ? 'font-semibold text-danger' : ''}`}>
                            {bNum ? formatRp(r[k]) : r[k]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="h-full min-h-80">
                <Chart aRows={aRows} bFull />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

export default function GoalDashboard({ vData, vAgenda, vSetor, onTab }) {
  const navigate = useNavigate()
  const R = readiness(vData, vAgenda, vSetor)
  const aPos = posRows(vData)
  const aFlow = flowRows(vSetor)
  const aPay = payRows(vData)
  const aUp = upcoming(vData, vAgenda)
  const [bAllPos, setAllPos] = useState(false)
  const goItem = (id) => navigate(`/savings/${vData.GoalId}?focus=item-${id}&n=${Date.now()}`)
  const goUp = (x) =>
    x.a
      ? x.a.Kind === 'PAY'
        ? navigate(payLink(vData, x.a))
        : navigate(`/savings/${vData.GoalId}?tab=prep&focus=agenda-${x.a.Key}&n=${Date.now()}`)
      : goItem(x.iItem)
  const nPayGoal = aPay.reduce((s, r) => s + r.Goal, 0)
  const nPayMonth = aPay.reduce((s, r) => s + r.Monthly, 0)
  const vLast = aFlow.at(-1)
  const vFirstShort = aFlow.find((r) => r.Short > 0)
  const aPeople = vData.People.filter((p) => p.Owe > 0 || p.Paid > 0)

  const vKUp = { late: ['bg-danger-soft text-danger', 'dbTagLate'], pay: ['bg-warning-soft text-warning', 'dbTagPay'], agenda: ['bg-info-soft text-link', 'dbTagAgenda'] }

  const upcomingCard = (
    <section className="card p-4">
      <div className="mb-2 flex items-baseline gap-2">
        <h3 className="card-title">{t('dbNext30')}</h3>
        <span className="text-xs text-muted">{aUp.length ? t('dbNItems', { n: aUp.length }) : ''}</span>
      </div>
      {aUp.length === 0 ? (
        <p className="text-sm text-muted">{t('dbNothingNext')}</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {aUp.slice(0, nUP).map((x, i) => (
            <li key={i} className="flex items-baseline gap-x-2">
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-bold uppercase ${vKUp[x.sKind][0]}`}>{t(vKUp[x.sKind][1])}</span>
              <button type="button" title={x.sTitle} className="min-w-0 flex-1 cursor-pointer truncate text-left text-body hover:text-link hover:underline" onClick={() => goUp(x)}>
                {x.sTitle}
                {x.nAmount ? <b className="ml-1 tabular-nums">{formatRp(x.nAmount)}</b> : null}
              </button>
              <span className="shrink-0 text-xs text-muted tabular-nums">{fmtDate(x.sDate)}</span>
            </li>
          ))}
        </ul>
      )}
      {aUp.length > nUP && (
        <button type="button" className="mt-2 cursor-pointer text-xs font-semibold text-link hover:underline" onClick={() => onTab(vAgenda ? 'prep' : 'budget')}>
          {t('dbAndMore', { n: aUp.length - nUP })} →
        </button>
      )}
    </section>
  )

  const posCard = (
    <section className="card p-4">
      <h3 className="card-title mb-2">{t('dbPerPos')}</h3>
      <ul className="space-y-2.5">
        {(bAllPos ? aPos : aPos.slice(0, nPOS)).map((p) => (
          <li key={p.id} className="text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <button type="button" className="min-w-0 cursor-pointer truncate text-left font-semibold text-ink hover:text-link hover:underline" onClick={() => goItem(p.id)}>
                {p.sName}
              </button>
              <span className={`shrink-0 text-xs font-semibold tabular-nums ${p.nOver ? 'text-danger' : p.nPct >= 100 ? 'text-success' : 'text-muted'}`}>
                {p.nOver ? t('dbOverBy', { v1: formatRp(p.nOver) }) : `${Math.round(p.nPct)}%`}
              </span>
            </div>
            <div className="mt-1">
              <Bar nPct={p.nPct} sCls={p.nOver ? 'bg-danger' : 'bg-accent'} />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        {aPos.length > nPOS && (
          <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => setAllPos(!bAllPos)}>
            {bAllPos ? t('showLess') : t('showAllN', { n: aPos.length })}
          </button>
        )}
        <button type="button" className="ml-auto cursor-pointer font-semibold text-link hover:underline" onClick={() => onTab('budget')}>
          {t('dbSeeBudget')} →
        </button>
      </div>
    </section>
  )

  const peopleCard =
    aPeople.length > 1 ? (
      <section className="card p-4">
        <h3 className="card-title mb-3">{t('dbPerPerson')}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {aPeople.map((p, i) => {
            const nPct = p.Owe > 0 ? Math.min(100, (p.Paid / p.Owe) * 100) : 0
            return (
              <div key={p.UserId} className="rounded-xl border border-line p-3">
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: aPERSON[i % 2] }}>
                    {initials(p.Name)}
                  </span>
                  <span className="min-w-0 truncate font-semibold text-ink">
                    {p.Name} <span className="font-normal text-muted">· {p.DefaultPct}%</span>
                  </span>
                </div>
                <div className="mt-2">
                  <Bar nPct={nPct} />
                </div>
                <div className="mt-1 flex justify-between text-xs text-muted">
                  <span>{t('dbPaidV1', { v1: formatRp(p.Paid) })}</span>
                  <span>{t('dbLeftV1', { v1: formatRp(p.Left) })}</span>
                </div>
              </div>
            )
          })}
        </div>
      </section>
    ) : null

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi sTitle={t('eventDay')}>
          {R.nDaysLeft != null ? (
            <>
              <p className="mt-1 text-xl font-extrabold sm:text-2xl text-link tabular-nums">{R.nDaysLeft >= 0 ? `H-${R.nDaysLeft}` : `H+${-R.nDaysLeft}`}</p>
              <p className="text-xs text-muted">{fmtDate(vData.EventDate, true)}</p>
              {R.nTimePct != null && (
                <div className="mt-2">
                  <Bar nPct={R.nTimePct} />
                  <p className="mt-1 text-[11px] text-muted">{t('dbTimePct', { n: Math.round(R.nTimePct) })}</p>
                </div>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">{t('dbNoEvent')}</p>
          )}
        </Kpi>
        <Kpi sTitle={t('dbPaidTitle')}>
          <div className="mt-1 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-2xl font-extrabold text-heading tabular-nums">{Math.round(R.nPaidPct)}%</p>
              <p className="text-xs text-muted">{t('dbPaidOf', { v1: formatRp(R.nPaid), v2: formatRp(R.nTotal) })}</p>
              <p className="mt-1 text-[11px] text-muted">{t('dbLeftV1', { v1: formatRp(R.nLeft) })}</p>
            </div>
            <Donut nPct={R.nPaidPct} />
          </div>
        </Kpi>
        <Kpi sTitle={t('dbAgendaTitle')}>
          {R.bAgenda ? (
            <>
              <p className="mt-1 text-xl font-extrabold sm:text-2xl text-heading tabular-nums">
                {R.nAgDone} / {R.nAgAll}
              </p>
              <div className="mt-1.5">
                <Bar nPct={R.nAgAll ? (R.nAgDone / R.nAgAll) * 100 : 0} />
              </div>
              <p className={`mt-1 text-xs ${R.nAgLate ? 'font-semibold text-danger' : 'text-muted'}`}>
                {R.nAgLate ? t('dbLateN', { n: R.nAgLate }) : t('dbNoLate')}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">{t('dbNoAgenda')}</p>
          )}
        </Kpi>
        <Kpi sTitle={t('dbFundTitle')}>
          {!R.bSetor ? (
            <p className="mt-1 text-sm text-muted">{t('loading')}</p>
          ) : R.vWarn ? (
            <>
              <p className="mt-1 text-xl font-extrabold sm:text-2xl text-danger">{t('dbShortWord')}</p>
              <p className="text-xs font-semibold text-danger">−{formatRp(R.vWarn.Short)}</p>
              <p className="text-xs text-muted">{t('dbShortPeriod', { v1: R.vWarn.Label })}</p>
              <button type="button" className="mt-1 cursor-pointer text-xs font-semibold text-link hover:underline" onClick={() => onTab('setoran')}>
                {t('stOpenTab')} →
              </button>
            </>
          ) : (
            <>
              <p className="mt-1 text-xl font-extrabold sm:text-2xl text-success">{t('dbSafeWord')}</p>
              <p className="text-xs text-muted">{t('dbSafeSub')}</p>
            </>
          )}
        </Kpi>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        {upcomingCard}
        {posCard}
        <ChartCard
          sTitle={t('dbFlowTitle')}
          sSub={vFirstShort ? t('dbFlowShort', { v1: vFirstShort.X, v2: formatRp(vFirstShort.Short) }) : vLast ? t('dbFlowOk') : ''}
          aRows={aFlow}
          Chart={FlowChart}
          sEmpty={t('dbFlowEmpty')}
          aCols={[['X', t('period')], ['Due', t('dbDue'), true], ['Fund', t('dbFund'), true], ['Short', t('dbShortCol'), true], ['Sug', t('dbSugLine'), true]]}
        />
        <ChartCard
          sTitle={t('dbPayTitle')}
          sSub={t('dbPaySub', { v1: formatRp(nPayGoal), v2: formatRp(nPayMonth) })}
          aRows={aPay}
          Chart={PayChart}
          sEmpty={t('dbPayEmpty')}
          aCols={[['X', t('period')], ['Goal', t('dbFromGoal'), true], ['Monthly', t('dbFromMonthly'), true]]}
        />
        {peopleCard && <div className="lg:col-span-2">{peopleCard}</div>}
      </div>
      <Note className="text-xs text-muted">{t('dbFoot')}</Note>
    </div>
  )
}
