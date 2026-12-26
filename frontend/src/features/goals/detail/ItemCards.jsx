// =========================
// TAMPILAN KARTU (HP & laptop, komponen yang sama): daftar pos -> masuk ke satu pos
// - HP: masuk per tingkat (pos -> kelompok), kartu hijau ringkasan + tombol Tambah / Catat bayar / Ubah
// - Laptop (bWide): kartu pos 3 kolom; di dalam pos: chip pos, kartu ringkasan pos, kelompok sebagai bagian
//   yang bisa dibuka-tutup dengan item 2 kolom, item tanpa kelompok di bagian "Item langsung di pos"
// - Tiap kartu: progress dibayar terhadap (realisasi atau anggaran)
// - Saat mencari / menyaring: daftar datar semua item yang cocok, lengkap dengan jalurnya
// =========================
import { useEffect, useState } from 'react'
import { formatRp } from '../../../shared/money.js'
import { useSticky } from '../../../shared/sticky.js'
import { t } from '../../../i18n/index.js'
import { isFiltering, leaves, whoLabel } from './budgetModel.js'
import { KidsOverNote, NodeNotes, PayBadge, PerPersonBox, WhoChip } from './ItemTree.jsx'
import { DetailSections, NextDue, Sec } from './ItemDetail.jsx'

const nSTEP = 3
// kepala kartu: gradasi warna aksen (ikut tema)
export const sHEAD_BG = 'linear-gradient(135deg, color-mix(in oklab, var(--c-accent) 85%, black), var(--c-accent) 60%, color-mix(in oklab, var(--c-accent) 75%, white))'

function findPath(aNodes, iId, aAnc = []) {
  for (const v of aNodes) {
    if (v.ItemId === iId) return [...aAnc, v]
    const a = findPath(v.Children, iId, [...aAnc, v])
    if (a) return a
  }
  return null
}

function Bar({ v, sCls = 'bg-accent' }) {
  const nBase = v.Actual ?? v.Budget
  const nPct = nBase > 0 ? Math.min(100, (v.Paid / nBase) * 100) : v.PayStatus === 'Paid' ? 100 : 0
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken">
      <div className={`h-full rounded-full ${sCls}`} style={{ width: `${nPct}%` }} />
    </div>
  )
}

export default function ItemCards({ vData, aNodes, aFocusIds = [], vF, bWide = false, onAdd, onEdit, onPay, onTerms, onMatch, onChanged }) {
  const [vSecOpen, setSecOpen] = useSticky(`goal.${vData.GoalId}.cardSec`, {}) // bagian kelompok tertutup (laptop)
  const [iCur, setCur] = useSticky(`goal.${vData.GoalId}.cardsAt`, null)
  const nStep = bWide ? 6 : nSTEP // laptop: 2–3 kolom, jadi mulai 6 kartu
  const [nShow, setShow] = useState(nStep)
  // dibuka dari link: masuk ke induk item yang dituju, tampilkan semua isinya
  useEffect(() => {
    if (aFocusIds.length) {
      setCur(aFocusIds.length > 1 ? aFocusIds[aFocusIds.length - 2] : null)
      setShow(999)
    }
  }, [aFocusIds.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const bCanEdit = vData.CanEdit && vData.Status !== 'CANCELLED'
  const bFilter = isFiltering(vF)
  const aPathRaw = iCur ? findPath(aNodes, iCur) || [] : []
  // laptop: selalu di tingkat pos (kelompok tampil sebagai bagian di dalamnya)
  const aPath = bWide ? aPathRaw.slice(0, 1) : aPathRaw
  const vCur = aPath[aPath.length - 1] || null
  const go = (id) => (setCur(id), setShow(nStep))

  const aList = bFilter ? leaves(aNodes) : (vCur ? vCur.Children : aNodes).map((v) => ({ v, aAnc: [] }))
  const aPage = aList.slice(0, nShow)

  function card({ v, aAnc }) {
    const bKids = v.Children.length > 0
    const bCancel = v.Status === 'CANCELLED'
    const sKind = [v.Kind === 'POS' ? t('kindPos') : v.Kind === 'GROUP' ? t('kindGroup') : t('kindItem'), v.Jenis].filter(Boolean).join(' · ')
    const aKids = v.Children.filter((c) => c.Status !== 'CANCELLED')
    return (
      <div key={v.ItemId} id={`item-${v.ItemId}`} className={`flex flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-card ${bCancel ? 'opacity-50' : ''}`}>
        {/* kepala kartu warna aksen */}
        <div
          role={bKids ? 'button' : undefined}
          tabIndex={bKids ? 0 : undefined}
          onClick={() => bKids && go(v.ItemId)}
          onKeyDown={(e) => bKids && e.key === 'Enter' && go(v.ItemId)}
          className={`px-4 py-3 text-white ${bKids ? 'cursor-pointer' : ''}`}
          style={{ background: sHEAD_BG }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold">{sKind}</span>
            <span className="rounded-full bg-white/95 [&>span]:block">
              <PayBadge s={v.PayStatus} bNoProof={v.NoProof} />
            </span>
          </div>
          {aAnc.length > 0 && <p className="mt-1.5 truncate text-[11px] opacity-80">{aAnc.map((x) => x.Name).join(' › ')}</p>}
          <div className="mt-1.5 flex items-end justify-between gap-3">
            <p className={`min-w-0 text-base leading-snug font-bold sm:text-[17px] ${bCancel ? 'line-through' : ''}`}>{v.Name}</p>
            <div className="shrink-0 text-right">
              <p className="text-base font-bold tabular-nums sm:text-[17px]">{formatRp(v.Budget)}</p>
              {v.Paid > 0 && <p className="text-[11px] opacity-85">{t('paid')} {formatRp(v.Paid)}</p>}
            </div>
          </div>
        </div>
        {!bKids && v.NextTerm && (
          <div className="px-4 pt-3">
            <NextDue v={v} bCanEdit={bCanEdit} onPay={onPay} />
          </div>
        )}
        <div className="px-4 py-3">
          <div className="flex justify-between gap-2 text-xs">
            {bKids ? (
              <span className="font-semibold text-ink">{t('kidsDoneOf', { done: v.Done, total: v.Leaves })}</span>
            ) : (
              <span className="text-muted">{v.Actual != null ? `${t('actual')} ${formatRp(v.Actual)}` : v.Estimate != null ? `${t('estimateShort')} ${formatRp(v.Estimate)}` : ''}</span>
            )}
            <span className="text-muted">
              {t('remainingToPay')} <b className="text-ink tabular-nums">{formatRp(v.Remaining)}</b>
            </span>
          </div>
          <Bar v={v} />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <WhoChip vData={vData} v={v} />
            <NodeNotes v={v} bShowEst={false} bLite />
          </div>
          <KidsOverNote v={v} bCanEdit={bCanEdit} onMatch={onMatch} />
        </div>
        {bKids ? (
          <Sec sKey={`goal.${vData.GoalId}.sec.card.${v.ItemId}.kids`} sTitle={t('secKids', { n: aKids.length })}>
            <div className="space-y-1 text-xs">
              {aKids.slice(0, 3).map((c) => (
                <div key={c.ItemId} className="flex justify-between gap-2">
                  <span className={c.PayStatus === 'Paid' ? 'text-faint' : 'text-body'}>
                    <span className={c.PayStatus === 'Paid' ? 'text-success' : 'text-faint'}>{c.PayStatus === 'Paid' ? '✓' : '○'}</span> {c.Name}
                  </span>
                  <span className="text-muted tabular-nums">{formatRp(c.Budget)}</span>
                </div>
              ))}
              {aKids.length > 3 && <p className="text-muted">{t('andNMore', { n: aKids.length - 3 })}</p>}
            </div>
          </Sec>
        ) : (
          <DetailSections v={v} vData={vData} bCanEdit={bCanEdit} bPhone={!bWide} bWide={bWide} onPay={onPay} onTerms={onTerms} onChanged={onChanged} sPrefix="card" />
        )}
        <div className="mt-auto" />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs">
          {bKids && (
            <button type="button" className="cursor-pointer font-semibold text-link" onClick={() => go(v.ItemId)}>
              {t('openItems', { n: v.Children.length })}
            </button>
          )}
          {bCanEdit && !bCancel && (
            <button type="button" className="cursor-pointer font-semibold text-link" onClick={() => onPay(v)}>
              + {t('recordPayment')}
            </button>
          )}
          {bCanEdit && !bKids && !bCancel && v.Kind !== 'GROUP' && !v.Terms?.length && onTerms && (
            <button type="button" className="cursor-pointer text-link" onClick={() => onTerms(v)}>
              {t('termsSet')}
            </button>
          )}
          {bCanEdit && (
            <button type="button" className="ml-auto cursor-pointer text-link" onClick={() => onEdit(v)}>
              {t('edit')}
            </button>
          )}
        </div>
      </div>
    )
  }

  // ===== Laptop: di dalam pos =====
  if (bWide && !bFilter && vCur) {
    const aGroups = vCur.Children.filter((c) => c.Kind === 'GROUP' && c.Children.length)
    const aDirect = vCur.Children.filter((c) => !(c.Kind === 'GROUP' && c.Children.length))
    const section = (sKey, sTitle, sSub, aItems, vGroup) => {
      const bOpen = vSecOpen[sKey] !== false
      return (
        <section key={sKey} className="card overflow-hidden p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-sunken/50 px-4 py-2.5">
            <button type="button" className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left" onClick={() => setSecOpen((o) => ({ ...o, [sKey]: !bOpen }))}>
              <span className="text-xs text-muted">{bOpen ? '▾' : '▸'}</span>
              <span className="font-semibold text-heading">{sTitle}</span>
              {vGroup && <span className="rounded border border-line px-1 text-[10.5px] text-muted">{t('kindGroupTag')}</span>}
              <span className="truncate text-xs text-muted">{sSub}</span>
            </button>
            {vGroup && <WhoChip vData={vData} v={vGroup} />}
            {vGroup && bCanEdit && (
              <span className="flex gap-3 text-xs">
                <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onAdd(vGroup)}>+ {t('addItem')}</button>
                {vGroup.Status !== 'CANCELLED' && (
                  <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => onPay(vGroup)}>{t('recordPayment')}</button>
                )}
                <button type="button" className="cursor-pointer text-muted hover:underline" onClick={() => onEdit(vGroup)}>{t('edit')}</button>
              </span>
            )}
          </div>
          {bOpen && (
            <div className="space-y-2 p-3">
              {vGroup && <KidsOverNote v={vGroup} bCanEdit={bCanEdit} onMatch={onMatch} />}
              <div className="grid gap-3 lg:grid-cols-2">{aItems.map((v) => card({ v, aAnc: [] }))}</div>
            </div>
          )}
        </section>
      )
    }
    return (
      <div className="space-y-3">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs">
          <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => go(null)}>‹ {t('allPos')}</button>
          <span className="text-faint">|</span>
          {aNodes.map((p) => (
            <button
              key={p.ItemId}
              type="button"
              onClick={() => go(p.ItemId)}
              aria-pressed={p.ItemId === vCur.ItemId}
              className={`cursor-pointer rounded-full border px-3 py-1 ${p.ItemId === vCur.ItemId ? 'sel font-semibold' : 'border-line text-body hover:bg-sunken'}`}
            >
              {p.Name}
            </button>
          ))}
        </nav>
        <div className="card flex flex-wrap items-start gap-4 px-4 py-3.5">
          <div className="min-w-60 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold text-heading">{vCur.Name}</span>
              <WhoChip vData={vData} v={vCur} />
              <PayBadge s={vCur.PayStatus} bNoProof={vCur.NoProof} />
            </p>
            <NodeNotes v={vCur} />
            <div className="max-w-xl">
              <Bar v={vCur} />
            </div>
          </div>
          <div className="flex gap-6 text-right text-xs text-muted">
            <div>
              {t('totalBudget')}
              <p className="text-base font-semibold text-heading tabular-nums">{formatRp(vCur.Budget)}</p>
            </div>
            <div>
              {t('paid')}
              <p className="text-base font-semibold text-heading tabular-nums">{formatRp(vCur.Paid)}</p>
            </div>
            <div>
              {t('remainingShort')}
              <p className="text-base font-semibold text-heading tabular-nums">{formatRp(vCur.Remaining)}</p>
            </div>
          </div>
          {bCanEdit && (
            <div className="flex w-full flex-wrap gap-2">
              <button type="button" className="btn btn-sm" onClick={() => onAdd(vCur)}>+ {t('addGroupOrItem')}</button>
              {vCur.Status !== 'CANCELLED' && <button type="button" className="btn btn-sm" onClick={() => onPay(vCur)}>{t('recordPayment')}</button>}
              <button type="button" className="btn btn-sm" onClick={() => onEdit(vCur)}>{t('edit')}</button>
            </div>
          )}
          <div className="w-full">
            <KidsOverNote v={vCur} bCanEdit={bCanEdit} onMatch={onMatch} />
            <PerPersonBox v={vCur} />
          </div>
        </div>
        {aGroups.map((g) =>
          section(`g${g.ItemId}`, g.Name, [g.Jenis, `${g.Done}/${g.Leaves} ${t('itemsDone')}`, formatRp(g.Budget), `${t('remainingShort')} ${formatRp(g.Remaining)}`].filter(Boolean).join(' · '), g.Children, g),
        )}
        {aDirect.length > 0 && section('direct', aGroups.length ? t('directItems') : t('contentsN', { n: aDirect.length }), aGroups.length ? `${aDirect.length} item` : '', aDirect, null)}
        {vCur.Children.length === 0 && <p className="text-sm text-muted">{t('posNoItemsYet')}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {!bFilter && vCur && (
        <>
          <nav className="flex flex-wrap items-center gap-1 text-xs text-link">
            <button type="button" className="cursor-pointer hover:underline" onClick={() => go(null)}>‹ {vData.Name}</button>
            {aPath.slice(0, -1).map((x) => (
              <span key={x.ItemId}>
                ›{' '}
                <button type="button" className="cursor-pointer hover:underline" onClick={() => go(x.ItemId)}>{x.Name}</button>
              </span>
            ))}
          </nav>
          <div
            className="rounded-2xl p-4 text-white shadow-sm"
            style={{ background: 'linear-gradient(135deg, var(--c-accent), color-mix(in oklab, var(--c-accent) 72%, white))' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs opacity-90">
                  {[t(vCur.Kind === 'POS' ? 'kindPos' : 'kindGroup'), vCur.Jenis, whoLabel(vData, vCur)].filter(Boolean).join(' · ')}
                </p>
                <p className="truncate text-lg font-semibold">{vCur.Name}</p>
              </div>
              <PayBadge s={vCur.PayStatus} bNoProof={vCur.NoProof} />
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums">{formatRp(vCur.Budget)}</p>
            <p className="text-xs opacity-90">{t('itemsDoneOf', { done: vCur.Done, total: vCur.Leaves })}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/30">
              <div className="h-full rounded-full bg-white" style={{ width: `${vCur.Budget ? Math.min(100, (vCur.Paid / vCur.Budget) * 100) : 0}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-xs">
              <span>{t('paid')} <b className="tabular-nums">{formatRp(vCur.Paid)}</b></span>
              <span>{t('remainingToPay')} <b className="tabular-nums">{formatRp(vCur.Remaining)}</b></span>
            </div>
            {bCanEdit && (
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs font-semibold">
                <button type="button" className="cursor-pointer rounded-xl bg-white/20 py-2 hover:bg-white/30" onClick={() => onAdd(vCur)}>
                  + {t('add')}
                </button>
                {vCur.Status !== 'CANCELLED' ? (
                  <button type="button" className="cursor-pointer rounded-xl bg-white/20 py-2 hover:bg-white/30" onClick={() => onPay(vCur)}>
                    {t('recordPayment')}
                  </button>
                ) : <span />}
                <button type="button" className="cursor-pointer rounded-xl bg-white/20 py-2 hover:bg-white/30" onClick={() => onEdit(vCur)}>
                  {t('edit')}
                </button>
              </div>
            )}
          </div>
          <KidsOverNote v={vCur} bCanEdit={bCanEdit} onMatch={onMatch} />
        </>
      )}
      <p className="text-sm font-semibold text-heading">
        {bFilter ? t('filteredItems', { n: aList.length }) : vCur ? t('contentsN', { n: aList.length }) : t('posListN', { n: aList.length })}
      </p>
      {aList.length === 0 && <p className="text-sm text-muted">{vData.Items.length ? t('noMatch') : t('noPosYetHint')}</p>}
      <div className={bWide ? `grid gap-3 ${vCur || bFilter ? 'lg:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'}` : 'space-y-3'}>{aPage.map(card)}</div>
      {aList.length > nStep && (
        <div className="flex gap-3 text-xs">
          {nShow < aList.length && (
            <>
              <button type="button" className="cursor-pointer font-semibold text-link" onClick={() => setShow(nShow + nStep)}>
                {t('showMoreN', { n: Math.min(nStep, aList.length - nShow) })}
              </button>
              <button type="button" className="cursor-pointer font-semibold text-link" onClick={() => setShow(aList.length)}>
                {t('showAllN', { n: aList.length })}
              </button>
            </>
          )}
          {nShow >= aList.length && (
            <button type="button" className="cursor-pointer font-semibold text-link" onClick={() => setShow(nStep)}>
              {t('showLess')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
