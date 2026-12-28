// =========================
// TAUTKAN TRANSAKSI LAMA ke pos / item (hanya menautkan; cap, laporan, periode tertutup enggak berubah)
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../../shared/api.service.js'
import Sheet from '../../../shared/Sheet.jsx'
import { fmtDate } from '../../../shared/dates.js'
import { textMatch } from '../../../shared/filterUtils.js'
import { formatRp } from '../../../shared/money.js'
import { useToast } from '../../../shared/Toast.jsx'
import { t } from '../../../i18n/index.js'
import SmartSelect from '../../../shared/SmartSelect.jsx'

export default function LinkSheet({ vData, aFlat, iTarget, onClose, onSaved }) {
  const toast = useToast()
  const [aRows, setRows] = useState(null)
  const [sQ, setQ] = useState('')
  const [sTarget, setTarget] = useState(String(iTarget || aFlat[0]?.ItemId || ''))
  const [vSel, setSel] = useState({})
  const [bBusy, setBusy] = useState(false)
  useEffect(() => {
    apiFetch(`/goals/${vData.GoalId}/link-candidates`).then(setRows).catch(() => setRows([]))
  }, [vData.GoalId])
  const aShown = (aRows || []).filter((r) => textMatch(sQ, [r.Category, r.Note, r.Wallet, r.By, String(r.Amount), r.Date]))
  const aPicked = Object.keys(vSel).filter((k) => vSel[k])

  async function save() {
    setBusy(true)
    try {
      await apiFetch(`/goals/items/${sTarget}/link`, {
        sMethod: 'POST',
        vBody: {
          transIds: aPicked.filter((k) => k.startsWith('T')).map((k) => Number(k.slice(1))),
          splitIds: aPicked.filter((k) => k.startsWith('S')).map((k) => Number(k.slice(1))),
        },
      })
      toast.success(t('linkedN', { n: aPicked.length }))
      onSaved()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }

  return (
    <Sheet sTitle={`${t('linkOldTitle')} · ${vData.Name}`} onClose={onClose} sWidth="sm:max-w-2xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-body">{t('toPos')}</span>
          <SmartSelect value={sTarget} onChange={(e) => setTarget(e.target.value)} className="mt-1 w-full input">
            {aFlat.map((n) => (
              <option key={n.ItemId} value={n.ItemId}>{n.Path}</option>
            ))}
          </SmartSelect>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-body">{t('search2')}</span>
          <input value={sQ} onChange={(e) => setQ(e.target.value)} placeholder={t('searchWalletNoteAmount')} className="mt-1 w-full input" />
        </label>
      </div>
      <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-line">
        {!aRows && <p className="p-3 text-sm text-muted">{t('loading')}</p>}
        {aRows && aShown.length === 0 && <p className="p-3 text-sm text-muted">{t('noTransactionsMatchTheFilter')}</p>}
        {aShown.map((r) => {
          const k = `${r.Kind === 'SPLIT' ? 'S' : 'T'}${r.Id}`
          return (
            <label key={k} className="flex cursor-pointer items-start gap-3 border-b border-line px-3 py-2 text-sm last:border-0 hover:bg-sunken">
              <input type="checkbox" checked={Boolean(vSel[k])} onChange={(e) => setSel((o) => ({ ...o, [k]: e.target.checked }))} className="mt-1 h-4 w-4" />
              <span className="min-w-0 flex-1">
                <span className="font-medium text-ink">{r.Category || '-'}</span>
                {r.IsSplit && <span className="ml-1 rounded-full bg-sunken px-1.5 text-[11px] text-muted">split bill</span>}
                <span className="block text-xs text-muted">
                  {fmtDate(r.Date)} · {r.Wallet} · {r.By}
                  {r.Note ? ` · “${r.Note}”` : ''}
                </span>
              </span>
              <span className="text-danger tabular-nums">{formatRp(r.Amount)}</span>
            </label>
          )
        })}
      </div>
      <p className="mt-2 text-xs text-muted">{t('linkOnlyHint')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={bBusy || !aPicked.length || !sTarget} onClick={save}>
          {t('linkNTrans', { n: aPicked.length })}
        </button>
        <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
      </div>
    </Sheet>
  )
}
