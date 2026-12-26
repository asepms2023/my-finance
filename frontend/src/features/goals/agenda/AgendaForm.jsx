// =========================
// TAMBAH / UBAH AGENDA (pop-up; HP dari bawah)
// Target dimundurkan -> kolom Alasan muncul & wajib. Riwayat perubahan tanggal ditampilkan.
// =========================
import { useState } from 'react'
import { apiFetch } from '../../../shared/api.service.js'
import FormField from '../../../shared/FormField.jsx'
import Sheet from '../../../shared/Sheet.jsx'
import { useToast } from '../../../shared/Toast.jsx'
import { t } from '../../../i18n/index.js'
import { dayMonth } from './agendaModel.js'

export default function AgendaForm({ vList, aFlat, vAgenda, onClose, onSaved }) {
  const toast = useToast()
  const bEdit = Boolean(vAgenda)
  const [vF, setF] = useState(() => ({
    title: vAgenda?.Title || '',
    target: vAgenda?.Target || '',
    start: vAgenda?.Start || '',
    pic: vAgenda?.Pic || '',
    itemId: vAgenda?.ItemId ? String(vAgenda.ItemId) : '',
    note: vAgenda?.Note || '',
    reason: '',
    done: vAgenda ? vAgenda.Status === 'DONE' : false,
    doneDate: vAgenda?.DoneDate || vList.Today,
  }))
  const [bBusy, setBusy] = useState(false)
  const [bAskDel, setAskDel] = useState(false)
  const set = (k) => (e) => setF((o) => ({ ...o, [k]: e.target.value }))
  const bLater = bEdit && vF.target && vF.target > vAgenda.Target
  const aPic = [...vList.People.map((p) => [p.Key, p.Name]), ...(vList.People.length > 1 ? [['BOTH', t('agBoth')]] : [])]

  async function save() {
    setBusy(true)
    try {
      const vBody = { ...vF, itemId: vF.itemId ? Number(vF.itemId) : null, start: vF.start || null, pic: vF.pic || null }
      if (bEdit) {
        await apiFetch(`/goals/agenda/${vAgenda.AgendaId}`, { sMethod: 'PUT', vBody })
        const bWasDone = vAgenda.Status === 'DONE'
        if (vF.done !== bWasDone || (vF.done && vF.doneDate !== vAgenda.DoneDate))
          await apiFetch(`/goals/agenda/${vAgenda.AgendaId}/done`, { sMethod: 'POST', vBody: { done: vF.done, date: vF.doneDate } })
      } else {
        await apiFetch(`/goals/${vList.GoalId}/agenda`, { sMethod: 'POST', vBody })
      }
      toast.success(t('saved'))
      onSaved()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }
  async function del() {
    setBusy(true)
    try {
      await apiFetch(`/goals/agenda/${vAgenda.AgendaId}`, { sMethod: 'DELETE' })
      toast.success(t('agDeleted'))
      onSaved()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }

  return (
    <Sheet sTitle={bEdit ? t('agEdit') : t('agAdd')} onClose={onClose} sWidth="sm:max-w-lg" bStatic>
      <div className="space-y-3">
        <FormField sLabel={`${t('agTitle')} *`} value={vF.title} maxLength={120} onChange={set('title')} placeholder={t('agTitlePh')} />
        <div className="grid grid-cols-2 gap-3">
          <FormField sLabel={`${t('agTarget')} *`} type="date" value={vF.target} onChange={set('target')} />
          <FormField sLabel={t('agStartOpt')} type="date" value={vF.start} max={vF.target || undefined} onChange={set('start')} />
        </div>
        {bLater && (
          <label className="block">
            <span className="text-sm font-medium text-body">{t('agReason')} *</span>
            <textarea className="input mt-1 w-full" rows={2} maxLength={200} value={vF.reason} onChange={set('reason')} placeholder={t('agReasonPh')} />
            <span className="mt-1 block text-xs text-muted">{t('agReasonHint', { from: dayMonth(vAgenda.Target), to: dayMonth(vF.target), n: (vAgenda.Moves || 0) + 1 })}</span>
          </label>
        )}
        <div>
          <span className="text-sm font-medium text-body">{t('agPic')}</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {[['', t('agNoPic')], ...aPic].map(([k, s]) => (
              <button
                key={k || 'none'}
                type="button"
                aria-pressed={vF.pic === k}
                onClick={() => setF((o) => ({ ...o, pic: k }))}
                className={`min-h-9 rounded-full border px-3 text-sm ${vF.pic === k ? 'sel' : 'border-line-strong text-body'}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="text-sm font-medium text-body">{t('agItemOpt')}</span>
          <select className="input mt-1 w-full" value={vF.itemId} onChange={set('itemId')}>
            <option value="">{t('agNoItem')}</option>
            {aFlat.map((n) => (
              <option key={n.ItemId} value={n.ItemId}>{n.Path}</option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-muted">{t('agItemHint')}</span>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-body">{t('note')}</span>
          <textarea className="input mt-1 w-full" rows={2} maxLength={300} value={vF.note} onChange={set('note')} />
        </label>
        <div className="flex flex-wrap items-end gap-3 rounded-xl bg-sunken px-3 py-2">
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-body">
            <input type="checkbox" className="h-4 w-4" checked={vF.done} onChange={(e) => setF((o) => ({ ...o, done: e.target.checked }))} />
            {t('agMarkDone')}
          </label>
          {vF.done && (
            <label className="block text-sm">
              <span className="text-xs text-muted">{t('agDoneDate')}</span>
              <input type="date" className="input mt-0.5 block !py-1.5" value={vF.doneDate} max={vList.Today} onChange={set('doneDate')} />
            </label>
          )}
        </div>
        {bEdit && vAgenda.Hist.length > 0 && (
          <div className="rounded-xl border border-line px-3 py-2 text-xs text-muted">
            <p className="font-semibold text-body">{t('agHistory', { n: vAgenda.Moves })}</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4">
              {vAgenda.Hist.map((h, i) => (
                <li key={i}>
                  {dayMonth(h.From)} → {dayMonth(h.To)}
                  {h.Reason ? ` · “${h.Reason}”` : ''}
                  {h.By ? ` · ${h.By}` : ''}
                </li>
              ))}
            </ol>
          </div>
        )}
        {bAskDel ? (
          <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm">
            <span className="mr-auto text-danger">{t('agDeleteQ')}</span>
            <button type="button" className="btn btn-sm" onClick={() => setAskDel(false)}>{t('cancel')}</button>
            <button type="button" className="btn btn-danger btn-sm" disabled={bBusy} onClick={del}>{t('delete')}</button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {bEdit && <button type="button" className="btn text-danger" onClick={() => setAskDel(true)}>{t('delete')}</button>}
            <span className="ml-auto flex gap-2">
              <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
              <button type="button" className="btn btn-primary" disabled={bBusy || !vF.title.trim() || !vF.target || (bLater && !vF.reason.trim())} onClick={save}>
                {bBusy ? t('saving') : t('save')}
              </button>
            </span>
          </div>
        )}
      </div>
    </Sheet>
  )
}
