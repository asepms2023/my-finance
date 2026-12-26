// =========================
// DAFTAR PERSIAPAN per bulan (laptop: baris; HP: kartu)
// Kotak centang = tandai selesai / buka lagi. Klik judul = ubah (pop-up).
// =========================
import { useNavigate } from 'react-router-dom'
import { fmtDate } from '../../../shared/dates.js'
import { t } from '../../../i18n/index.js'
import { groupByMonth, hLabel, monthName, payLink, stateOf, stateText, subBits, vSTATE } from './agendaModel.js'

export function PicChip({ a }) {
  if (!a.PicName) return <span className="text-xs text-faint">–</span>
  const bBoth = a.Pic === 'BOTH'
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${bBoth ? 'bg-sunken text-body' : 'bg-info-soft text-link'}`}>
      {bBoth ? t('agBoth') : a.PicName}
    </span>
  )
}

export function StatePill({ a }) {
  const s = stateOf(a)
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${vSTATE[s][0]}`}>{stateText(a)}</span>
}

export function PayTag({ a }) {
  return (
    <>
      <span className="mr-1.5 rounded-full bg-info-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-link">{t('agPayTag')}</span>
      {a?.Short && a.Status !== 'DONE' && (
        <span className="mr-1.5 rounded-full bg-danger-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-danger" title={t('stTabShort')}>{t('stFundsShortTag')}</span>
      )}
    </>
  )
}

export function DoneBox({ a, bCanEdit, onToggle }) {
  const bDone = a.Status === 'DONE'
  if (a.Kind === 'PAY')
    return (
      <span
        className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[10px] font-bold ${bDone ? 'bg-success text-white' : 'bg-info-soft text-link'}`}
        title={t('agPayHint')}
      >
        {bDone ? '✓' : 'Rp'}
      </span>
    )
  return (
    <input
      type="checkbox"
      className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-accent)] disabled:cursor-default"
      checked={bDone}
      disabled={!bCanEdit}
      aria-label={bDone ? t('agReopen') : t('agMarkDone')}
      title={bDone ? t('agReopen') : t('agMarkDone')}
      onChange={() => onToggle(a)}
    />
  )
}

function ItemLink({ vList, a }) {
  const navigate = useNavigate()
  if (!a.ItemId || a.Kind === 'PAY') return null
  return (
    <button
      type="button"
      className="ml-1.5 cursor-pointer text-xs whitespace-nowrap text-link hover:underline"
      onClick={(e) => (e.stopPropagation(), navigate(payLink(vList, a)))}
    >
      ↗ {a.ItemPath.split(' › ').pop()}
    </button>
  )
}

export default function AgendaList({ vList, aItems, bPhone, onOpen, onToggle }) {
  const aGroups = groupByMonth(aItems)
  if (!aItems.length) return <p className="card px-4 py-4 text-sm text-muted">{vList.Items.length ? t('agNoMatch') : t('agEmpty')}</p>
  if (bPhone)
    return (
      <div className="space-y-3">
        {aGroups.map(([k, a]) => (
          <section key={k} className="space-y-2">
            <h3 className="text-xs font-semibold text-muted">
              {monthName(k)} · {t('agNDone', { n: a.filter((x) => x.Status === 'DONE').length, total: a.length })}
            </h3>
            {a.map((x) => (
              <div key={x.Key} id={`agenda-${x.Key}`} className="card flex gap-3 px-3 py-2.5">
                <DoneBox a={x} bCanEdit={vList.CanEdit} onToggle={onToggle} />
                <div className="min-w-0 flex-1">
                  <button type="button" className={`text-left text-sm font-semibold ${x.Status === 'DONE' ? 'font-normal text-faint line-through' : 'text-ink'}`} onClick={() => onOpen(x)}>
                    {x.Kind === 'PAY' && <PayTag a={x} />}
                    {x.Title}
                  </button>
                  <p className="text-xs text-muted">
                    {subBits(x).join(' · ')}
                    <ItemLink vList={vList} a={x} />
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-body">{fmtDate(x.Target)}</span>
                    <span className="text-muted">· {hLabel(x.HMinus)}</span>
                    <PicChip a={x} />
                    <StatePill a={x} />
                  </div>
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    )
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-panel">
      {aGroups.map(([k, a]) => (
        <section key={k}>
          <div className="flex items-center gap-2 border-t border-line bg-sunken px-4 py-2 text-xs text-muted first:border-t-0">
            <b className="text-sm text-heading">{monthName(k)}</b>
            {t('agNDone', { n: a.filter((x) => x.Status === 'DONE').length, total: a.length })}
          </div>
          {a.map((x) => (
            <div
              key={x.Key}
              id={`agenda-${x.Key}`}
              className="grid grid-cols-[20px_minmax(0,1fr)_110px_70px_120px_130px] items-start gap-3 border-t border-line px-4 py-2.5 text-sm"
            >
              <DoneBox a={x} bCanEdit={vList.CanEdit} onToggle={onToggle} />
              <div className="min-w-0">
                <button type="button" className={`text-left font-medium hover:underline ${x.Status === 'DONE' ? 'font-normal text-faint line-through' : 'text-ink'}`} onClick={() => onOpen(x)}>
                  {x.Kind === 'PAY' && <PayTag a={x} />}
                  {x.Title}
                </button>
                <ItemLink vList={vList} a={x} />
                {subBits(x).length > 0 && <p className="text-xs text-muted">{subBits(x).join(' · ')}</p>}
              </div>
              <span className="tabular-nums">{fmtDate(x.Target)}</span>
              <span className="text-xs text-muted tabular-nums">{hLabel(x.HMinus)}</span>
              <span><PicChip a={x} /></span>
              <span><StatePill a={x} /></span>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
