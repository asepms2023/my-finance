// =========================
// DETAIL GOAL - bagian kecil: kartu ringkasan, chip, Hari-H (baris & form), pilih jenis anak, tampilan tersimpan
// Dipecah dari GoalDetailPage.jsx (< 350 baris per file)
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../../shared/api.service.js'
import InfoTip from '../../../shared/InfoTip.jsx'
import { useToast } from '../../../shared/Toast.jsx'
import Sheet from '../../../shared/Sheet.jsx'
import { t } from '../../../i18n/index.js'
import { fmtDate } from '../../../shared/dates.js'
import FormField from '../../../shared/FormField.jsx'

export const sMQ = '(max-width: 639px)'

export function useIsPhone() {
  const [b, setB] = useState(() => window.matchMedia(sMQ).matches)
  useEffect(() => {
    const vMq = window.matchMedia(sMQ)
    const fn = (e) => setB(e.matches)
    vMq.addEventListener('change', fn)
    return () => vMq.removeEventListener('change', fn)
  }, [])
  return b
}

export const readView = (k, s) => {
  try {
    return localStorage.getItem(k) || s
  } catch {
    return s
  }
}

export const saveView = (k, s) => {
  try {
    localStorage.setItem(k, s)
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
}

export function flatten(aNodes, sPrefix = '') {
  return aNodes.flatMap((n) => {
    const sPath = sPrefix ? `${sPrefix} › ${n.Name}` : n.Name
    return [{ ItemId: n.ItemId, Path: sPath, Kind: n.Kind, Node: n }, ...flatten(n.Children, sPath)]
  })
}

export function Chip({ bGood, children }) {
  return (
    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${bGood ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
      {children}
    </span>
  )
}

export function Card({ sTitle, sValue, children, sTip }) {
  return (
    <div className="card min-w-0 flex-1 basis-40 px-4 py-3">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">
        {sTip ? <InfoTip sTitle={sTitle} aLines={[sTip]}>{sTitle}</InfoTip> : sTitle}
      </p>
      <p className="mt-1 text-base font-bold text-heading tabular-nums sm:text-lg">{sValue}</p>
      <div className="text-xs text-muted">{children}</div>
    </div>
  )
}

// Hari-H di bawah nama goal: "Hari-H Sab, 29 Mei 2027 · H-154 · ubah" / "+ Hari-H" (membuka tab Persiapan)
export function EventLine({ vData, onEdit }) {
  const bEdit = vData.CanEdit && vData.Status !== 'CANCELLED'
  if (!vData.EventDate)
    return bEdit ? (
      <button type="button" className="mt-1 cursor-pointer text-xs text-link hover:underline" onClick={onEdit} title={t('eventDateHint')}>
        + {t('eventSet')}
      </button>
    ) : null
  const nDays = Math.round((Date.parse(`${vData.EventDate}T00:00:00Z`) - Date.parse(`${vData.Today}T00:00:00Z`)) / 86400000)
  return (
    <p className="mt-1 text-sm text-muted">
      {t('eventDay')} <b className="text-heading">{fmtDate(vData.EventDate, true)}</b>
      {' · '}
      <b className={nDays >= 0 ? 'text-link' : 'text-muted'}>{nDays > 0 ? `H-${nDays}` : nDays === 0 ? t('eventToday') : t('eventPassed')}</b>
      {bEdit && (
        <button type="button" className="ml-2 cursor-pointer text-xs text-link hover:underline" onClick={onEdit}>{t('edit')}</button>
      )}
    </p>
  )
}

export function EventSheet({ vData, onClose, onSaved }) {
  const toast = useToast()
  const [sDate, setDate] = useState(vData.EventDate || '')
  const [bBusy, setBusy] = useState(false)
  async function save(sVal) {
    setBusy(true)
    try {
      await apiFetch(`/goals/${vData.GoalId}/event`, { sMethod: 'PUT', vBody: { eventDate: sVal || null } })
      toast.success(t('saved'))
      onSaved()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }
  return (
    <Sheet sTitle={t('eventDateOptional')} onClose={onClose} sWidth="sm:max-w-sm">
      <div className="space-y-3">
        <FormField sLabel={t('eventDay')} type="date" value={sDate} min={vData.EventDate ? undefined : vData.Today} onChange={(e) => setDate(e.target.value)} sHint={t('eventDateHint')} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={bBusy || !sDate} onClick={() => save(sDate)}>{t('save')}</button>
          <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          {vData.EventDate && (
            <button type="button" className="btn ml-auto text-danger" disabled={bBusy} onClick={() => save(null)}>{t('eventClear')}</button>
          )}
        </div>
      </div>
    </Sheet>
  )
}

export function ChildKindSheet({ vNode, onPick, onClose }) {
  return (
    <Sheet sTitle={`${t('addInto')} ${vNode.Name}`} onClose={onClose} sWidth="sm:max-w-sm">
      <div className="space-y-2">
        <button type="button" className="btn w-full justify-start" onClick={() => onPick('ITEM')}>
          {t('kindItem')} <span className="ml-2 text-xs text-muted">{t('kindItemHint')}</span>
        </button>
        <button type="button" className="btn w-full justify-start" onClick={() => onPick('GROUP')}>
          {t('kindGroup')} <span className="ml-2 text-xs text-muted">{t('kindGroupHint')}</span>
        </button>
      </div>
    </Sheet>
  )
}
