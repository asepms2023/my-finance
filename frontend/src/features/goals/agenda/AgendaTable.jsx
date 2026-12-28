// =========================
// TABEL PERSIAPAN (laptop & HP): kolom Agenda tetap di kiri saat digeser
// Judul kolom bersama (shared/table): klik label = urutkan, corong = filter
// =========================
import { useMemo } from 'react'
import { fmtDate } from '../../../shared/dates.js'
import { useColTable } from '../../../shared/table/useColTable.jsx'
import { t, useLang } from '../../../i18n/index.js'
import { hLabel, stateOf, subBits, vSTATE } from './agendaModel.js'
import { DoneBox, PayTag, PicChip, StatePill } from './AgendaList.jsx'

export default function AgendaTable({ vList, aItems: aIn, onOpen, onToggle, sTblKey = 'agenda.tbl' }) {
  const sTH = 'px-2 py-2 text-left font-semibold whitespace-nowrap'
  const sLang = useLang() // judul kolom ikut berganti bahasa tanpa memuat ulang
  const aCols = useMemo(
    () => [
      { sKey: 'title', sLabel: t('agTitle'), sKind: 'list', get: (a) => a.Title || '', fmt: (x) => x || '–' },
      { sKey: 'target', sLabel: t('agTarget'), sKind: 'list', sSort: 'date', get: (a) => a.Target || '', fmt: (x) => (x ? fmtDate(x) : '–') },
      { sKey: 'start', sLabel: t('agStart'), sKind: null, sSort: 'date', get: (a) => a.Start || null },
      { sKey: 'h', sLabel: 'H-', sKind: null, bNum: true, get: (a) => (a.HMinus == null ? null : Number(a.HMinus)) },
      { sKey: 'pic', sLabel: t('agPic'), sKind: 'list', get: (a) => (a.Pic === 'BOTH' ? t('agBoth') : a.PicName || ''), fmt: (x) => x || '–' },
      { sKey: 'state', sLabel: t('status'), sKind: 'list', get: (a) => stateOf(a), fmt: (x) => t(vSTATE[x]?.[1] || 'agOpen') },
      { sKey: 'item', sLabel: t('agItem'), sKind: 'list', get: (a) => a.ItemPath || '', fmt: (x) => x || '–' },
      { sKey: 'moved', sLabel: t('agMoved'), sKind: null, bNum: true, get: (a) => (a.Moves ? Number(a.Moves) : null) },
      { sKey: 'note', sLabel: t('note'), sKind: 'list', get: (a) => (a.Kind === 'PAY' ? subBits(a).join(' · ') : a.Note || ''), fmt: (x) => x || '–' },
    ],
    [sLang], // eslint-disable-line react-hooks/exhaustive-deps -- teks t() ikut bahasa aktif
  )
  const { aOut: aItems, head, chips } = useColTable(aIn, aCols, sTblKey)
  return (
    <>
    {chips}
    <div className="tbl-scroll rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="thead-acc text-xs">
          <tr>
            <th className="sticky left-0 z-[2] bg-accent-soft px-3 py-2 text-left font-bold" style={{ minWidth: 240 }}>{head('title')}</th>
            <th className={sTH}>{head('target')}</th>
            <th className={sTH}>{head('start')}</th>
            <th className={sTH}>{head('h')}</th>
            <th className={sTH}>{head('pic')}</th>
            <th className={sTH}>{head('state')}</th>
            <th className={sTH}>{head('item')}</th>
            <th className={sTH}>{head('moved')}</th>
            <th className={sTH}>{head('note')}</th>
          </tr>
        </thead>
        <tbody>
          {aItems.length === 0 && (
            <tr>
              <td colSpan={9} className="px-3 py-4 text-muted">{vList.Items.length ? t('agNoMatch') : t('agEmpty')}</td>
            </tr>
          )}
          {aItems.map((a) => (
            <tr key={a.Key} id={`agenda-${a.Key}`} className="group border-t border-line align-top hover:bg-sunken/60">
              <td className="sticky left-0 z-[1] bg-panel px-3 py-2 group-hover:bg-sunken">
                <span className="flex gap-2">
                  <DoneBox a={a} bCanEdit={vList.CanEdit} onToggle={onToggle} />
                  <button type="button" className={`text-left hover:underline ${a.Status === 'DONE' ? 'text-faint line-through' : 'font-medium text-ink'}`} onClick={() => onOpen(a)}>
                    {a.Kind === 'PAY' && <PayTag a={a} />}
                    {a.Title}
                  </button>
                </span>
              </td>
              <td className="px-2 py-2 whitespace-nowrap tabular-nums">{fmtDate(a.Target)}</td>
              <td className="px-2 py-2 whitespace-nowrap text-muted tabular-nums">{a.Start ? fmtDate(a.Start) : '–'}</td>
              <td className="px-2 py-2 text-xs whitespace-nowrap text-muted">{hLabel(a.HMinus)}</td>
              <td className="px-2 py-2"><PicChip a={a} /></td>
              <td className="px-2 py-2"><StatePill a={a} /></td>
              <td className="max-w-[220px] px-2 py-2 text-xs text-muted">{a.ItemPath || '–'}</td>
              <td className="px-2 py-2 text-xs text-muted">{a.Moves ? `${a.Moves}×` : '–'}</td>
              <td className="max-w-[260px] px-2 py-2 text-xs text-muted">{a.Kind === 'PAY' ? subBits(a).join(' · ') : a.Note || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  )
}
