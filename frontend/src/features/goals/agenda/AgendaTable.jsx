// =========================
// TABEL PERSIAPAN (laptop & HP): kolom Agenda tetap di kiri saat digeser
// =========================
import { fmtDate } from '../../../shared/dates.js'
import { t } from '../../../i18n/index.js'
import { hLabel, subBits } from './agendaModel.js'
import { DoneBox, PayTag, PicChip, StatePill } from './AgendaList.jsx'

export default function AgendaTable({ vList, aItems, onOpen, onToggle }) {
  const sTH = 'px-2 py-2 text-left font-semibold whitespace-nowrap'
  return (
    <div className="tbl-scroll rounded-xl border border-line bg-panel">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="thead-acc text-xs">
          <tr>
            <th className="sticky left-0 z-[2] bg-accent-soft px-3 py-2 text-left font-bold" style={{ minWidth: 240 }}>{t('agTitle')}</th>
            <th className={sTH}>{t('agTarget')}</th>
            <th className={sTH}>{t('agStart')}</th>
            <th className={sTH}>H-</th>
            <th className={sTH}>{t('agPic')}</th>
            <th className={sTH}>{t('status')}</th>
            <th className={sTH}>{t('agItem')}</th>
            <th className={sTH}>{t('agMoved')}</th>
            <th className={sTH}>{t('note')}</th>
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
  )
}
