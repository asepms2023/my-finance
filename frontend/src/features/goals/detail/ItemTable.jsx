// =========================
// TAMPILAN TABEL DATAR: satu baris per item (seperti sheet Excel)
// - Laptop: Pos · Kelompok · Jenis · Item · Ditanggung · Anggaran · Estimasi · Aktual · Selisih · Dibayar · Sisa · Status
// - HP: kolom Item tetap di kiri, geser ke kanan untuk kolom lain
// - Klik judul kolom untuk mengurutkan; baris total di bawah; pos tanpa rincian = satu baris (item "—")
// - Sisa batas pos yang belum dirinci tampil sebagai baris kuning
// =========================
import { useMemo, useState } from 'react'
import { useSticky } from '../../../shared/sticky.js'
import { usePaged } from '../../../shared/Collapsible.jsx'
import { formatRp } from '../../../shared/money.js'
import { t } from '../../../i18n/index.js'
import { tableRows } from './budgetModel.js'
import { Diff, PayBadge, WhoChip } from './ItemTree.jsx'

const sTH = 'px-2 py-2 font-semibold whitespace-nowrap'
const sNUM = 'px-2 py-2 text-right tabular-nums whitespace-nowrap'
const Dash = () => <span className="text-faint">–</span>
const LinkIco = ({ a }) =>
  a?.length ? (
    <a href={a[0]} target="_blank" rel="noopener noreferrer nofollow" className="ml-1 text-[11px] text-link" title={a[0]}>
      ↗{a.length > 1 ? a.length : ''}
    </a>
  ) : null

export default function ItemTable({ vData, aShaped, vF, bPhone, iFocus = 0, onEdit, onPay }) {
  const [vSort, setSort] = useSticky(`goal.${vData.GoalId}.tableSort`, { k: '', bDesc: false })
  const sFzKey = bPhone ? 'myf-goaltbl-freeze-hp' : 'myf-goaltbl-freeze-laptop'
  const aFzOpt = bPhone ? [[0, t('off')], [1, t('kindPos')]] : [[0, t('off')], [1, t('kindPos')], [4, t('freezePosToItem')]]
  const [vFzAll, setFzAll] = useState(() => {
    const read = (k, d) => {
      try {
        const v = window.localStorage.getItem(k)
        return v == null ? d : Number(v)
      } catch {
        return d
      }
    }
    return { 'myf-goaltbl-freeze-hp': read('myf-goaltbl-freeze-hp', 1), 'myf-goaltbl-freeze-laptop': read('myf-goaltbl-freeze-laptop', 4) }
  })
  const nFz = vFzAll[sFzKey]
  const setFz = (n) => {
    try {
      window.localStorage.setItem(sFzKey, String(n)) // diingat per perangkat (laptop / HP), seperti tabel Expense
    } catch {
      /* penyimpanan browser tidak tersedia */
    }
    setFzAll((o) => ({ ...o, [sFzKey]: n }))
  }
  const bJoint = vData.Scope === 'JOINT' && vData.People.length > 1
  const bCanEdit = vData.CanEdit && vData.Status !== 'CANCELLED'
  const aBase = useMemo(() => tableRows(vData, aShaped, vData.Items, vF), [vData, aShaped, vF])
  const aRows = useMemo(() => {
    if (!vSort.k) return aBase
    const vNum = ['Budget', 'Estimate', 'Actual', 'Diff', 'Paid', 'Remaining'].includes(vSort.k)
    const a = [...aBase].sort((x, y) =>
      vNum ? (x[vSort.k] ?? -Infinity) - (y[vSort.k] ?? -Infinity) : String(x[vSort.k] || '').localeCompare(String(y[vSort.k] || '')),
    )
    return vSort.bDesc ? a.reverse() : a
  }, [aBase, vSort])
  const { aPage: aRaw, footer } = usePaged(aRows, 3, JSON.stringify(vF), { sKey: `goal${vData.GoalId}`, nStartAt: Math.max(0, aRows.findIndex((r) => !r.bUnalloc && r.v.ItemId === iFocus)) }) // urutkan tidak mengubah jumlah baris yang tampil
  // nama pos / kelompok yang sama dengan baris di atasnya dibuat samar (lebih mudah dibaca seperti Excel)
  const aPage = aRaw.map((r, i) => ({
    ...r,
    bSamePos: i > 0 && aRaw[i - 1].iPos === r.iPos,
    bSameGroup: i > 0 && aRaw[i - 1].iPos === r.iPos && Boolean(r.sGroup) && aRaw[i - 1].sGroup === r.sGroup,
  }))
  const sum = (k) => aRows.reduce((n, r) => n + (r[k] || 0), 0)
  const nAct = aRows.filter((r) => r.Actual != null)
  const nDiff = nAct.reduce((n, r) => n + (r.Diff || 0), 0)

  const Th = ({ k, sLabel, bRight, className = '' }) => (
    <th className={`${sTH} ${bRight ? 'text-right' : 'text-left'} ${className}`}>
      <button
        type="button"
        className="cursor-pointer hover:text-ink"
        onClick={() => setSort((o) => (o.k === k ? (o.bDesc ? { k: '', bDesc: false } : { k, bDesc: true }) : { k, bDesc: false }))}
      >
        {sLabel}
        {vSort.k === k && <span className="ml-0.5">{vSort.bDesc ? '▼' : '▲'}</span>}
      </button>
    </th>
  )

  // kolom beku (bisa dimatikan): laptop Mati / Pos / Pos s.d. Item, HP Mati / Pos. Lebar tetap supaya posisi kiri pas.
  const sFz = 'sticky z-10 bg-panel'
  const sEdge = 'shadow-[1px_0_0_var(--color-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'
  const fz = (i, sCls) => (i < nFz ? `${sFz} ${sCls} ${i === nFz - 1 ? sEdge : ''}` : '')
  const vFZ = bPhone
    ? { pos: fz(0, 'left-0 w-[110px] min-w-[110px] max-w-[110px]') }
    : {
        pos: `${fz(0, 'left-0')} w-[150px] min-w-[150px] max-w-[150px]`,
        grp: `${fz(1, 'left-[150px]')} w-[150px] min-w-[150px] max-w-[150px]`,
        jen: `${fz(2, 'left-[300px]')} w-[100px] min-w-[100px] max-w-[100px]`,
        itm: `${fz(3, 'left-[400px]')} w-[200px] min-w-[200px] max-w-[200px]`,
      }
  const cells = (r) => {
    const v = r.v
    const sItem = r.bUnalloc ? (
      <span className="text-warning">{t('unallocatedRow')}</span>
    ) : (
      <span className="font-medium text-ink">{r.sItem || '—'}</span>
    )
    const aLinks = !r.bUnalloc && v.Links.length > 0 && (
      <a href={v.Links[0]} target="_blank" rel="noopener noreferrer nofollow" title={t('linkN', { n: '' }).trim()} className="ml-1 text-[11px] text-link" onClick={(e) => e.stopPropagation()}>
        ↗{v.Links.length > 1 ? v.Links.length : ''}
      </a>
    )
    const vAct = bCanEdit && (
      <span className="flex gap-2 text-xs">
        {!r.bUnalloc && v.Status !== 'CANCELLED' && (
          <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => onPay(v)}>
            {t('payShort')}
          </button>
        )}
        <button type="button" className="cursor-pointer text-muted hover:underline" onClick={() => onEdit(v)}>
          {t('edit')}
        </button>
      </span>
    )
    if (bPhone) {
      return (
        <>
          <td className={`px-2 py-2 ${vFZ.pos} ${r.bUnalloc ? '!bg-warning-soft' : ''}`}>
            <p className={`truncate ${r.bSamePos ? 'text-faint' : ''}`} title={r.sPos}>{r.sPos}</p>
          </td>
          <td className="px-2 py-2">
            <div className="max-w-[160px]">
              {sItem}
              {aLinks}
              {r.sGroup && <p className="truncate text-[11px] text-muted">{r.sGroup}</p>}
            </div>
          </td>
          <td className="px-2 py-2 whitespace-nowrap">{r.sJenis || <Dash />}</td>
          {bJoint && <td className="px-2 py-2"><WhoChip vData={vData} v={v} /></td>}
          <td className={sNUM}>{formatRp(r.Budget)}</td>
          <td className={sNUM}>{r.Paid ? formatRp(r.Paid) : <Dash />}</td>
          <td className={sNUM}>{formatRp(r.Remaining)}</td>
          <td className="px-2 py-2">{!r.bUnalloc && <PayBadge s={r.PayStatus} bNoProof={r.NoProof} />}</td>
          <td className="px-2 py-2">{vAct}</td>
        </>
      )
    }
    return (
      <>
        <td className={`px-2 py-2 ${vFZ.pos} ${r.bUnalloc ? '!bg-warning-soft' : ''}`}>
          <p className={`truncate ${r.bSamePos ? 'text-faint' : ''}`} title={r.sPos}>
            {r.sPos}
            {!r.bSamePos && <LinkIco a={r.aPosLinks} />}
          </p>
        </td>
        <td className={`px-2 py-2 ${vFZ.grp} ${r.bUnalloc ? '!bg-warning-soft' : ''}`}>
          <p className={`truncate ${r.bSameGroup ? 'text-faint' : ''}`} title={r.sGroup}>
            {r.sGroup || <Dash />}
            {!r.bSameGroup && <LinkIco a={r.aGroupLinks} />}
          </p>
        </td>
        <td className={`px-2 py-2 ${vFZ.jen} ${r.bUnalloc ? '!bg-warning-soft' : ''}`}>
          <p className="truncate">{r.sJenis || <Dash />}</p>
        </td>
        <td className={`px-2 py-2 ${vFZ.itm} ${r.bUnalloc ? '!bg-warning-soft' : ''}`}>
          {sItem}
          {aLinks}
        </td>
        {bJoint && <td className="px-2 py-2"><WhoChip vData={vData} v={v} /></td>}
        <td className={sNUM}>{formatRp(r.Budget)}</td>
        <td className={sNUM}>{r.Estimate != null ? formatRp(r.Estimate) : <Dash />}</td>
        <td className={sNUM}>{r.Actual != null ? formatRp(r.Actual) : <Dash />}</td>
        <td className={sNUM}><Diff n={r.Diff} bShort /></td>
        <td className={sNUM}>{r.Paid ? formatRp(r.Paid) : <Dash />}</td>
        <td className={sNUM}>{formatRp(r.Remaining)}</td>
        <td className="px-2 py-2">{!r.bUnalloc && <PayBadge s={r.PayStatus} bNoProof={r.NoProof} />}</td>
        <td className="px-2 py-2">{vAct}</td>
      </>
    )
  }

  const nCols = bPhone ? 8 + (bJoint ? 1 : 0) : 12 + (bJoint ? 1 : 0)
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-1 text-xs">
        {bPhone && <span className="mr-auto text-muted">{t('tableSwipeHint')}</span>}
        <span className={`mr-1 text-muted ${bPhone ? '' : 'ml-auto'}`}>{t('freeze')}</span>
        {aFzOpt.map(([n, sLabel]) => (
          <button
            key={n}
            type="button"
            onClick={() => setFz(n)}
            aria-pressed={nFz === n}
            className={`rounded-md border px-2 py-0.5 ${nFz === n ? 'sel' : 'border-line-strong text-muted hover:bg-sunken'}`}
          >
            {sLabel}
          </button>
        ))}
      </div>
      <div className="tbl-scroll rounded-xl border border-line bg-panel">
        <table className={`w-full text-sm ${bPhone ? 'min-w-[620px]' : 'min-w-[1240px]'}`}>
          <thead className="thead-acc text-xs">
            {bPhone ? (
              <tr>
                <Th k="sPos" sLabel={t('kindPos')} className={`${vFZ.pos} !bg-accent-soft`} />
                <Th k="sItem" sLabel={t('colItemGroup')} />
                <Th k="sJenis" sLabel={t('colJenis')} />
                {bJoint && <Th k="sWho" sLabel={t('colWho')} />}
                <Th k="Budget" sLabel={t('itemBudget')} bRight />
                <Th k="Paid" sLabel={t('paid')} bRight />
                <Th k="Remaining" sLabel={t('remainingShort')} bRight />
                <Th k="PayStatus" sLabel={t('status')} />
                <th className={sTH} />
              </tr>
            ) : (
              <tr>
                <Th k="sPos" sLabel={t('kindPos')} className={`${vFZ.pos} !bg-accent-soft`} />
                <Th k="sGroup" sLabel={t('kindGroup')} className={`${vFZ.grp} !bg-accent-soft`} />
                <Th k="sJenis" sLabel={t('colJenis')} className={`${vFZ.jen} !bg-accent-soft`} />
                <Th k="sItem" sLabel={t('kindItem')} className={`${vFZ.itm} !bg-accent-soft`} />
                {bJoint && <Th k="sWho" sLabel={t('colWho')} />}
                <Th k="Budget" sLabel={t('itemBudget')} bRight />
                <Th k="Estimate" sLabel={t('itemEstimate')} bRight />
                <Th k="Actual" sLabel={t('actual')} bRight />
                <Th k="Diff" sLabel={t('difference')} bRight />
                <Th k="Paid" sLabel={t('paid')} bRight />
                <Th k="Remaining" sLabel={t('remainingToPay')} bRight />
                <Th k="PayStatus" sLabel={t('status')} />
                <th className={sTH} />
              </tr>
            )}
          </thead>
          <tbody>
            {aRows.length === 0 && (
              <tr>
                <td colSpan={nCols} className="p-4 text-sm text-muted">{vData.Items.length ? t('noMatch') : t('noPosYetHint')}</td>
              </tr>
            )}
            {aPage.map((r) => (
              <tr key={r.sKey} id={r.bUnalloc ? undefined : `item-${r.v.ItemId}`} className={`border-t border-line align-top ${r.bUnalloc ? 'bg-warning-soft/50' : ''} ${r.v.Status === 'CANCELLED' ? 'opacity-50' : ''}`}>
                {cells(r)}
              </tr>
            ))}
          </tbody>
          {aRows.length > 0 && (
            <tfoot className="border-t border-line bg-sunken/60 font-semibold">
              {bPhone ? (
                <tr>
                  <td className={`px-2 py-2 ${vFZ.pos} !bg-sunken`}>{t('totalRowsN', { n: aRows.length })}</td>
                  <td />
                  <td />
                  {bJoint && <td />}
                  <td className={sNUM}>{formatRp(sum('Budget'))}</td>
                  <td className={sNUM}>{formatRp(sum('Paid'))}</td>
                  <td className={sNUM}>{formatRp(sum('Remaining'))}</td>
                  <td colSpan={2} />
                </tr>
              ) : (
                <tr>
                  <td className={`px-2 py-2 ${vFZ.pos} !bg-sunken`}>{t('totalRowsN', { n: aRows.length })}</td>
                  <td className={`${vFZ.grp} !bg-accent-soft`} />
                  <td className={`${vFZ.jen} !bg-accent-soft`} />
                  <td className={`${vFZ.itm} !bg-accent-soft`} />
                  {bJoint && <td />}
                  <td className={sNUM}>{formatRp(sum('Budget'))}</td>
                  <td className={sNUM}>{formatRp(sum('Estimate'))}</td>
                  <td className={sNUM}>{nAct.length ? formatRp(sum('Actual')) : <Dash />}</td>
                  <td className={sNUM}>{nAct.length ? <Diff n={nDiff} bShort /> : <Dash />}</td>
                  <td className={sNUM}>{formatRp(sum('Paid'))}</td>
                  <td className={sNUM}>{formatRp(sum('Remaining'))}</td>
                  <td colSpan={2} />
                </tr>
              )}
            </tfoot>
          )}
        </table>
      </div>
      {footer}
    </div>
  )
}
