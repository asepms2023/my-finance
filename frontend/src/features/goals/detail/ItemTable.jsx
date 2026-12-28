// =========================
// TAMPILAN TABEL DATAR: satu baris per item (seperti sheet Excel)
// - Laptop: Pos · Kelompok · Jenis · Item · Ditanggung · Anggaran · Estimasi · Aktual · Selisih · Dibayar · Sisa · Status
// - Kolom Pos selalu menempel di kiri saat tabel digeser (laptop & HP)
// - Judul kolom bersama (shared/table): klik label = urutkan, corong = filter; baris total di bawah;
//   pos tanpa rincian = satu baris (item "—")
// - Sisa batas pos yang belum dirinci tampil sebagai baris kuning
// =========================
import { useMemo } from 'react'
import { useColTable } from '../../../shared/table/useColTable.jsx'
import { usePaged } from '../../../shared/Collapsible.jsx'
import { formatRp } from '../../../shared/money.js'
import { t, useLang } from '../../../i18n/index.js'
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
  const bJoint = vData.Scope === 'JOINT' && vData.People.length > 1
  const bCanEdit = vData.CanEdit && vData.Status !== 'CANCELLED'
  const aBase = useMemo(() => tableRows(vData, aShaped, vData.Items, vF), [vData, aShaped, vF])
  const sLang = useLang() // judul kolom ikut berganti bahasa tanpa memuat ulang
  const aColDefs = useMemo(() => {
    const pay = { None: t('payNone'), Partial: t('payPartial'), Paid: t('payPaid'), Cancelled: t('payCancelled') }
    const n = (k) => (r) => (r[k] == null ? null : Number(r[k]))
    return [
      { sKey: 'sPos', sLabel: t('kindPos'), sKind: 'list', get: (r) => r.sPos || '' },
      { sKey: 'sGroup', sLabel: t('kindGroup'), sKind: 'list', get: (r) => r.sGroup || '', fmt: (x) => x || '–' },
      { sKey: 'sJenis', sLabel: t('colJenis'), sKind: 'list', get: (r) => r.sJenis || '', fmt: (x) => x || '–' },
      { sKey: 'sItem', sLabel: bPhone ? t('colItemGroup') : t('kindItem'), sKind: 'list', get: (r) => (r.bUnalloc ? '' : r.sItem || ''), fmt: (x) => x || '–' },
      { sKey: 'sWho', sLabel: t('colWho'), sKind: 'list', get: (r) => r.sWho || '', fmt: (x) => x || '–' },
      { sKey: 'Budget', sLabel: t('itemBudget'), sKind: 'num', bRight: true, get: n('Budget') },
      { sKey: 'Estimate', sLabel: t('itemEstimate'), sKind: 'num', bRight: true, get: n('Estimate') },
      { sKey: 'Actual', sLabel: t('actual'), sKind: 'num', bRight: true, get: n('Actual') },
      { sKey: 'Diff', sLabel: t('difference'), sKind: 'num', bRight: true, get: n('Diff') },
      { sKey: 'Paid', sLabel: t('paid'), sKind: 'num', bRight: true, get: n('Paid') },
      { sKey: 'Remaining', sLabel: bPhone ? t('remainingShort') : t('remainingToPay'), sKind: 'num', bRight: true, get: n('Remaining') },
      { sKey: 'PayStatus', sLabel: t('status'), sKind: 'list', get: (r) => (r.bUnalloc ? '' : r.PayStatus || 'None'), fmt: (x) => pay[x] || '–' },
    ]
  }, [bPhone, sLang])
  const { aOut: aRows, head, chips, sResetKey } = useColTable(aBase, aColDefs, `goal.${vData.GoalId}.items`)
  const { aPage: aRaw, footer } = usePaged(aRows, 3, `${JSON.stringify(vF)}-${sResetKey}`, { sKey: `goal${vData.GoalId}`, nStartAt: Math.max(0, aRows.findIndex((r) => !r.bUnalloc && r.v.ItemId === iFocus)) }) // urutkan tidak mengubah jumlah baris yang tampil
  // nama pos / kelompok yang sama dengan baris di atasnya dibuat samar (lebih mudah dibaca seperti Excel)
  const aPage = aRaw.map((r, i) => ({
    ...r,
    bSamePos: i > 0 && aRaw[i - 1].iPos === r.iPos,
    bSameGroup: i > 0 && aRaw[i - 1].iPos === r.iPos && Boolean(r.sGroup) && aRaw[i - 1].sGroup === r.sGroup,
  }))
  const sum = (k) => aRows.reduce((n, r) => n + (r[k] || 0), 0)
  const nAct = aRows.filter((r) => r.Actual != null)
  const nDiff = nAct.reduce((n, r) => n + (r.Diff || 0), 0)

  // fungsi biasa (bukan komponen) agar menu filter tidak tertutup saat tabel dirender ulang
  const th = (k, bRight = false, className = '') => <th key={k} className={`${sTH} ${bRight ? 'text-right' : 'text-left'} ${className}`}>{head(k)}</th>

  // kolom Pos selalu menempel di kiri (lebar tetap); kolom lain lebar tetap agar tabel rapi
  const sEdge = 'sticky left-0 z-10 bg-panel shadow-[1px_0_0_var(--color-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'
  const vFZ = bPhone
    ? { pos: `${sEdge} w-[110px] min-w-[110px] max-w-[110px]` }
    : {
        pos: `${sEdge} w-[150px] min-w-[150px] max-w-[150px]`,
        grp: 'w-[150px] min-w-[150px] max-w-[150px]',
        jen: 'w-[100px] min-w-[100px] max-w-[100px]',
        itm: 'w-[200px] min-w-[200px] max-w-[200px]',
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
      {bPhone && <p className="mb-1.5 text-xs text-muted">{t('tableSwipeHint')}</p>}
      {chips}
      <div className="tbl-scroll rounded-xl border border-line bg-panel">
        <table className={`w-full text-sm ${bPhone ? 'min-w-[620px]' : 'min-w-[1240px]'}`}>
          <thead className="thead-acc text-xs">
            {bPhone ? (
              <tr>
                {th('sPos', false, `${vFZ.pos} !bg-accent-soft`)}
                {th('sItem')}
                {th('sJenis')}
                {bJoint && th('sWho')}
                {th('Budget', true)}
                {th('Paid', true)}
                {th('Remaining', true)}
                {th('PayStatus')}
                <th className={sTH} />
              </tr>
            ) : (
              <tr>
                {th('sPos', false, `${vFZ.pos} !bg-accent-soft`)}
                {th('sGroup', false, `${vFZ.grp} !bg-accent-soft`)}
                {th('sJenis', false, `${vFZ.jen} !bg-accent-soft`)}
                {th('sItem', false, `${vFZ.itm} !bg-accent-soft`)}
                {bJoint && th('sWho')}
                {th('Budget', true)}
                {th('Estimate', true)}
                {th('Actual', true)}
                {th('Diff', true)}
                {th('Paid', true)}
                {th('Remaining', true)}
                {th('PayStatus')}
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
                  <td className={vFZ.grp} />
                  <td className={vFZ.jen} />
                  <td className={vFZ.itm} />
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
