// =========================
// TAMPILAN POHON (laptop): pos -> kelompok -> item, dengan garis hierarki
// - Tiap tingkat bisa buka/tutup; mulai 3 baris: "+3" · "Semua" · "Lebih sedikit"
// - Kolom: Ditanggung (goal bersama) · Anggaran · Aktual · Selisih · Dibayar · Sisa bayar · Status
// - Saat filter aktif: semua jalur yang cocok otomatis terbuka
// =========================
import { Fragment } from 'react'
import { formatRp } from '../../../shared/money.js'
import { useSticky } from '../../../shared/sticky.js'
import { sLOCALE, t } from '../../../i18n/index.js'
import { NextTermNote } from './Terms.jsx'
import { DetailSections, NextDue } from './ItemDetail.jsx'
import { whoLabel, whoTone } from './budgetModel.js'

const nSTEP = 3
const nIND = 22 // jarak indentasi per tingkat
const xLine = (i) => 12 + i * nIND + 8 // posisi garis untuk tingkat i (tengah tombol ▸)
const sTD = 'px-1.5 py-2 text-right tabular-nums whitespace-nowrap'

export function PayBadge({ s, bNoProof }) {
  if (s === 'Paid' && bNoProof)
    return (
      <span title={t('payNoProofHint')} className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-warning">
        {t('payNoProof')}
      </span>
    )
  const v = {
    None: ['bg-sunken text-muted', 'payNone'],
    Partial: ['bg-warning-soft text-warning', 'payPartial'],
    Paid: ['bg-success-soft text-success', 'payPaid'],
    Cancelled: ['bg-sunken text-faint line-through', 'payCancelled'],
  }[s] || ['bg-sunken text-muted', 'payNone']
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${v[0]}`}>{t(v[1])}</span>
}

export function WhoChip({ vData, v }) {
  const s = whoLabel(vData, v)
  if (!s) return null
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${whoTone(vData, v)}`}>{s}</span>
}

export function Diff({ n, bShort }) {
  if (n == null) return <span className="text-faint">–</span>
  return (
    <span className={n >= 0 ? 'text-success' : 'text-danger'}>
      {n >= 0 ? '+' : '−'}
      {formatRp(Math.abs(n))}
      {!bShort && <span className="ml-1 text-[11px] text-muted">{n >= 0 ? t('saved2') : t('over')}</span>}
    </span>
  )
}

// Keterangan di bawah nama (dipakai Pohon & Kartu)
export function NodeNotes({ v, bShowEst = true, bLite = false, bNoAgenda = false }) {
  const bKids = v.Children.length > 0
  const aBits = []
  if (bKids) aBits.push(`${v.Done}/${v.Leaves} ${t('itemsDone')}`)
  if (v.Jenis) aBits.push(v.Jenis)
  if (bShowEst && v.Estimate != null && !bKids) aBits.push(`${t('estimateShort')} ${formatRp(v.Estimate)}`)
  if (v.Unallocated > 0) aBits.push(t('unallocatedN', { amount: formatRp(v.Unallocated) }))
  if (v.Note) aBits.push(v.Note)
  return (
    <div className="text-xs text-muted">
      {aBits.join(' · ')}
      {v.Links.map((s, i) => (
        <a key={i} href={s} target="_blank" rel="noopener noreferrer nofollow" className="ml-1.5 text-link hover:underline">
          ↗ {t('linkN', { n: v.Links.length > 1 ? i + 1 : '' }).trim()}
        </a>
      ))}
      {v.EstimateOver && <span className="ml-1 text-warning">⚠ {t('estimateOverBudget')}</span>}
      {v.NeedDeal && <span className="ml-1 text-warning">⚠ {t('needDealPrice')}</span>}
      {v.Kind === 'GROUP' && !bKids && <span className="ml-1 text-warning">⚠ {t('emptyGroupHint')}</span>}
      {v.BudgetMissing && <span className="ml-1 rounded-full bg-warning-soft px-1.5 font-semibold text-warning">{t('budgetMissing')}</span>}
      {!bLite && <NextTermNote v={v} />}
      {!bLite && !bNoAgenda && v.Agendas?.length > 0 && (
        <span className="block">
          {t('agOnItem')}{' '}
          {v.Agendas.map((a, i) => (
            <span key={i} className={a.Done ? 'line-through' : ''}>
              {i > 0 && ' · '}
              {new Date(`${a.Target}T00:00:00Z`).toLocaleDateString(sLOCALE, { day: 'numeric', month: 'short', timeZone: 'UTC' })} {a.Title}
            </span>
          ))}
        </span>
      )}
    </div>
  )
}

// Bagian per orang (goal bersama): bagian · sudah · sisa
export function PerPersonBox({ v, bCompact }) {
  // orang dengan 0% dan belum membayar apa pun tidak ditampilkan
  const aPP = (v.PerPerson || []).filter((p) => p.Pct > 0 || p.Paid > 0)
  // kartu ringkas: kalau hanya satu orang yang menanggung, angkanya sama dengan sisa bayar -> tidak perlu
  if (!aPP.length || v.Status === 'CANCELLED' || (bCompact && aPP.length === 1)) return null
  return (
    <div className={`rounded-lg border border-line bg-sunken/50 px-2.5 py-1.5 text-xs ${bCompact ? '' : 'mt-1.5 max-w-xl'}`}>
      {!bCompact && <p className="mb-0.5 font-semibold text-body">{t('perPersonTitle')}</p>}
      {aPP.map((p) => (
        <p key={p.UserId} className="flex flex-wrap items-center gap-x-1.5 text-muted">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: v.PerPerson.indexOf(p) ? '#2dd4bf' : '#60a5fa' }} />
          <span className="font-medium text-body">
            {p.Name}
            {aPP.length > 1 && ` ${p.Pct}%`}
          </span>
          <span>
            {t('ppShare')} <b className="text-body tabular-nums">{formatRp(p.Share)}</b> · {t('ppPaid')}{' '}
            <b className="text-body tabular-nums">{formatRp(p.Paid)}</b> · {t('ppLeft')}{' '}
            <b className={`tabular-nums ${p.Remaining > 0 ? 'text-ink' : 'text-success'}`}>{formatRp(p.Remaining)}</b>
          </span>
          {p.Remaining > 0 && v.Remaining <= 0 && <span className="text-faint">({t('ppCoveredByOther')})</span>}
        </p>
      ))}
    </div>
  )
}

// Peringatan batas pos lebih kecil dari total rincian + tombol "Samakan dengan rincian"
export function KidsOverNote({ v, bCanEdit, onMatch }) {
  if (!v.KidsOver) return null
  // saat KidsOver, Budget = total rincian (dari server, tidak terpengaruh filter)
  const nKids = v.Budget
  return (
    <div className="mt-1.5 rounded-lg border border-warning/40 bg-warning-soft px-2.5 py-1.5 text-xs leading-relaxed text-warning">
      ⚠ {t('kidsOverFull', { own: formatRp(v.OwnBudget), kids: formatRp(nKids) })}
      {bCanEdit && (
        <button type="button" className="ml-1.5 cursor-pointer font-semibold text-link hover:underline" onClick={() => onMatch(v)}>
          {t('matchKids')}
        </button>
      )}
    </div>
  )
}

export default function ItemTree({ vData, aNodes, aFocusIds = [], vOpen, bForceOpen, toggle, onAdd, onEdit, onPay, onLink, onTerms, onMatch, onChanged }) {
  const [vShow, setShow] = useSticky(`goal.${vData.GoalId}.treeShow`, {}) // key -> jumlah baris yang tampil
  const bJoint = vData.Scope === 'JOINT' && vData.People.length > 1
  const nCols = bJoint ? 8 : 7
  const bCanEdit = vData.CanEdit && vData.Status !== 'CANCELLED'

  // aGuide[i] = true kalau tingkat i masih punya saudara di bawahnya (garis vertikal diteruskan)
  function Guides({ aGuide, nLevel, bLast, bOpenKids }) {
    return (
      <>
        {aGuide.slice(1, Math.max(1, nLevel)).map((b, i) =>
          b ? <span key={i} className="absolute top-0 bottom-0 border-l-[1.5px] border-line-strong" style={{ left: xLine(i) }} /> : null,
        )}
        {nLevel > 0 && (
          <>
            <span className={`absolute top-0 border-l-[1.5px] border-line-strong ${bLast ? 'h-[19px]' : 'bottom-0'}`} style={{ left: xLine(nLevel - 1) }} />
            <span className="absolute top-[18px] w-[11px] border-t-[1.5px] border-line-strong" style={{ left: xLine(nLevel - 1) }} />
          </>
        )}
        {bOpenKids && <span className="absolute top-[28px] bottom-0 border-l-[1.5px] border-line-strong" style={{ left: xLine(nLevel) }} />}
      </>
    )
  }

  // baris detail (terbuka) di bawah item: garis leluhur + garis saudara diteruskan tanpa sambungan mendatar
  function DetailGuides({ aGuide, nLevel, bLast }) {
    return (
      <>
        {aGuide.slice(1, Math.max(1, nLevel)).map((b, i) =>
          b ? <span key={i} className="absolute top-0 bottom-0 border-l-[1.5px] border-line-strong" style={{ left: xLine(i) }} /> : null,
        )}
        {nLevel > 0 && !bLast && <span className="absolute top-0 bottom-0 border-l-[1.5px] border-line-strong" style={{ left: xLine(nLevel - 1) }} />}
      </>
    )
  }

  function renderList(aList, sKey, nLevel, aGuide) {
    const n = bForceOpen || aList.some((x) => aFocusIds.includes(x.ItemId)) ? aList.length : (vShow[sKey] ?? nSTEP)
    const aPage = aList.slice(0, n)
    const bMoreRow = !bForceOpen && aList.length > nSTEP
    return (
      <>
        {aPage.map((v, i) => renderNode(v, nLevel, [...aGuide, i < aPage.length - 1 || bMoreRow], i === aPage.length - 1 && !bMoreRow))}
        {bMoreRow && (
          <tr>
            <td colSpan={nCols} className="relative py-1.5 text-xs" style={{ paddingLeft: 12 + nLevel * nIND + 20 }}>
              {aGuide.slice(1).map((b, i) => (b ? <span key={i} className="absolute top-0 bottom-0 border-l-[1.5px] border-line-strong" style={{ left: xLine(i) }} /> : null))}
              {nLevel > 0 && <span className="absolute top-0 h-[14px] border-l-[1.5px] border-line-strong" style={{ left: xLine(nLevel - 1) }} />}
              {n < aList.length && (
                <>
                  <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => setShow((o) => ({ ...o, [sKey]: n + nSTEP }))}>
                    {t('showMoreN', { n: Math.min(nSTEP, aList.length - n) })}
                  </button>
                  {' · '}
                  <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => setShow((o) => ({ ...o, [sKey]: aList.length }))}>
                    {t('showAllN', { n: aList.length })}
                  </button>
                </>
              )}
              {n >= aList.length && (
                <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => setShow((o) => ({ ...o, [sKey]: nSTEP }))}>
                  {t('showLess')}
                </button>
              )}
            </td>
          </tr>
        )}
      </>
    )
  }

  function renderNode(v, nLevel, aGuide, bLast) {
    const bKids = v.Children.length > 0
    const bOpen = bForceOpen || vOpen.has(v.ItemId)
    const nPad = 12 + nLevel * nIND
    const bCancel = v.Status === 'CANCELLED'
    const bToggle = bKids || v.Payments.length > 0 || v.PerPerson?.length > 0 || v.Terms?.length > 0 || v.Agendas?.length > 0
    const sName = nLevel === 0 ? 'text-[15px] font-extrabold' : nLevel === 1 ? 'text-[14px] font-bold' : 'text-[13.5px] font-semibold'
    return (
      <Fragment key={v.ItemId}>
        <tr id={`item-${v.ItemId}`} className={`border-t border-line align-top ${nLevel === 0 && bOpen ? 'bg-accent-soft/50' : ''} ${bCancel ? 'opacity-50' : ''}`}>
          <td className="relative py-2.5 pr-2" style={{ paddingLeft: nPad }}>
            <Guides aGuide={aGuide} nLevel={nLevel} bLast={bLast} bOpenKids={bOpen && bKids} />
            <div className="flex items-start gap-1">
              <button
                type="button"
                onClick={() => bToggle && toggle(v.ItemId)}
                className={`relative w-4 shrink-0 cursor-pointer bg-inherit text-muted ${bToggle ? '' : 'invisible'}`}
                aria-label={bOpen ? t('collapse') : t('expand')}
              >
                {bOpen ? '▾' : '▸'}
              </button>
              <div className="min-w-0 flex-1">
                <span className={`${sName} leading-snug text-ink ${bCancel ? 'line-through' : ''}`}>{v.Name}</span>
                {v.Kind === 'GROUP' && <span className="ml-1.5 rounded border border-line px-1 text-[10.5px] text-muted">{t('kindGroupTag')}</span>}
                <NodeNotes v={v} bNoAgenda />
                {bCanEdit && (
                  <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs">
                    {v.Kind !== 'ITEM' && (
                      <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onAdd(v)}>
                        + {v.Kind === 'POS' ? t('addGroupOrItem') : t('addItem')}
                      </button>
                    )}
                    {!bCancel && (
                      <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => onPay(v)}>
                        {t('recordPayment')}
                      </button>
                    )}
                    <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onLink(v)} title={t('linkOld')}>
                      {t('linkShort')}
                    </button>
                    {!bKids && !bCancel && v.Kind !== 'GROUP' && onTerms && (
                      <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onTerms(v)}>
                        {v.Terms?.length ? t('termsEdit') : t('termsSet')}
                      </button>
                    )}
                    <button type="button" className="cursor-pointer text-muted hover:underline" onClick={() => onEdit(v)}>
                      {t('edit')}
                    </button>
                  </div>
                )}
                <KidsOverNote v={v} bCanEdit={bCanEdit} onMatch={onMatch} />
                {bOpen && bKids && <PerPersonBox v={v} />}
              </div>
            </div>
          </td>
          {bJoint && (
            <td className="px-2 py-2">
              <WhoChip vData={vData} v={v} />
            </td>
          )}
          <td className={sTD}>{formatRp(v.Budget)}</td>
          <td className={sTD}>{v.Actual != null ? formatRp(v.Actual) : <span className="text-faint">–</span>}</td>
          <td className={sTD}>
            <Diff n={v.Diff} bShort />
          </td>
          <td className={sTD}>{v.Paid ? formatRp(v.Paid) : <span className="text-faint">–</span>}</td>
          <td className={sTD}>{formatRp(v.Remaining)}</td>
          <td className="px-2 py-2">
            <PayBadge s={v.PayStatus} bNoProof={v.NoProof} />
          </td>
        </tr>
        {bOpen && !bKids && (v.PerPerson?.length > 1 || v.Terms?.length > 0 || v.Payments.length > 0 || v.Agendas?.length > 0) && (
          <tr>
            <td colSpan={99} className="relative pr-3 pb-3" style={{ paddingLeft: nPad + 20 }}>
              <DetailGuides aGuide={aGuide} nLevel={nLevel} bLast={bLast} />
              <div className="max-w-4xl overflow-hidden rounded-xl border border-line bg-panel">
                {v.NextTerm && (
                  <div className="p-3">
                    <NextDue v={v} bCanEdit={bCanEdit} onPay={onPay} />
                  </div>
                )}
                <div className="grid md:grid-cols-2 md:[&>*:nth-child(odd)]:border-r md:[&>*:nth-child(odd)]:border-line">
                  <DetailSections v={v} vData={vData} bCanEdit={bCanEdit} bWide onPay={onPay} onTerms={onTerms} onChanged={onChanged} sPrefix="tree" />
                </div>
              </div>
            </td>
          </tr>
        )}
        {bOpen && bKids && renderList(v.Children, `n${v.ItemId}`, nLevel + 1, aGuide)}
      </Fragment>
    )
  }

  const sTH = 'px-2 py-2 text-right font-semibold whitespace-nowrap align-bottom'
  return (
    <div className="tbl-scroll rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[880px] text-sm">
        <thead className="thead-acc text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-semibold whitespace-nowrap" style={{ width: '42%', minWidth: 300 }}>{t('posGroupItem')}</th>
            {bJoint && <th className={`${sTH} text-left`}>{t('colWho')}</th>}
            <th className={sTH}>{t('itemBudget')}</th>
            <th className={sTH}>{t('actual')}</th>
            <th className={sTH}>{t('difference')}</th>
            <th className={sTH}>{t('paid')}</th>
            <th className={sTH}>{t('remainingShort')}</th>
            <th className={`${sTH} text-left`}>{t('status')}</th>
          </tr>
        </thead>
        <tbody>
          {aNodes.length === 0 ? (
            <tr>
              <td colSpan={nCols} className="p-4 text-sm text-muted">{vData.Items.length ? t('noMatch') : t('noPosYetHint')}</td>
            </tr>
          ) : (
            renderList(aNodes, 'root', 0, [])
          )}
        </tbody>
      </table>
    </div>
  )
}
