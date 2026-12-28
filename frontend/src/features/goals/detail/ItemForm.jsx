// =========================
// FORM POS / KELOMPOK / ITEM (pop-up)
// Item: anggaran wajib (> 0). Pos / kelompok tanpa isi: boleh kosong (nanti mengikuti rincian).
// Pos / kelompok yang punya isi: "Total rincian" otomatis + "Batas anggaran" opsional (amplop).
// Ditanggung: ikut induk / goal, atau atur sendiri (persen saya, sisanya pasangan). Hanya goal bersama.
// =========================
import { useState } from 'react'
import { apiFetch } from '../../../shared/api.service.js'
import { Notice } from '../../../shared/AuthCard.jsx'
import FormField from '../../../shared/FormField.jsx'
import MoneyInput from '../../../shared/MoneyInput.jsx'
import Sheet from '../../../shared/Sheet.jsx'
import { formatRp } from '../../../shared/money.js'
import { useToast } from '../../../shared/Toast.jsx'
import { t } from '../../../i18n/index.js'
import SmartSelect from '../../../shared/SmartSelect.jsx'

const vKIND = { POS: 'kindPos', GROUP: 'kindGroup', ITEM: 'kindItem' }

export default function ItemForm({ vData, vNode, vNew, aFlat = [], onClose, onSaved }) {
  // vNode = node yang diubah; vNew = { kind, parentId } untuk tambah baru
  const toast = useToast()
  const sKind = vNode?.Kind || vNew.kind
  const bHasKids = Boolean(vNode?.Children?.length)
  const vMe = vData.People.find((p) => p.IsMe)
  const vPartner = vData.People.find((p) => !p.IsMe)
  const bJoint = vData.Scope === 'JOINT' && vPartner
  // item baru ikut "ditanggung" induknya
  const vEff = vNode?.SplitEff || aFlat.find((n) => n.ItemId === vNew?.parentId)?.Node?.SplitEff || {}
  const [vF, setF] = useState({
    name: vNode?.Name || '',
    jenis: vNode?.Jenis || '',
    budget: vNode ? String(vNode.OwnBudget || '') : '',
    estimate: vNode?.Estimate != null ? String(vNode.Estimate) : '',
    deal: vNode?.Deal != null ? String(vNode.Deal) : '',
    links: vNode?.Links?.length ? [...vNode.Links] : [''],
    note: vNode?.Note || '',
    status: vNode?.Status || 'PLAN',
    bOwnSplit: Boolean(vNode?.Split),
    moveTo: '',
    myPct: vNode?.Split ? (vNode.Split[String(vMe?.UserId)] ?? 50) : (vEff[String(vMe?.UserId)] ?? vMe?.DefaultPct ?? 50),
  })
  // tujuan pindah: pos / kelompok lain (bukan dirinya, isinya, atau induknya sekarang)
  const aMine = new Set(vNode ? [vNode.ItemId, ...aFlat.filter((n) => n.Path.startsWith(`${aFlat.find((x) => x.ItemId === vNode.ItemId)?.Path} ›`)).map((n) => n.ItemId)] : [])
  const aMove = aFlat.filter((n) => n.Kind !== 'ITEM' && !aMine.has(n.ItemId) && n.ItemId !== vNode?.ParentId && !(sKind === 'GROUP' && bHasKids && n.Kind === 'GROUP'))
  const sParentPath = aFlat.find((n) => n.ItemId === vNode?.ParentId)?.Path || ''
  const [sErr, setErr] = useState('')
  const [bAskDel, setAskDel] = useState(false)
  const [bBusy, setBusy] = useState(false)
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? v.target.value : v }))
  const nKids = bHasKids ? vNode.Children.filter((c) => c.Status !== 'CANCELLED').reduce((n, c) => n + c.Budget, 0) : 0
  const nBudget = Number(String(vF.budget || '0').replace(/[^\d]/g, '')) || 0
  const bItemLeaf = sKind === 'ITEM' && !bHasKids
  const bNeedBudget = bItemLeaf && vF.status !== 'CANCELLED' && nBudget <= 0

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    const vBody = {
      kind: sKind,
      parentId: vNew?.parentId ?? null,
      name: vF.name,
      jenis: vF.jenis || null,
      budget: vF.budget || '0',
      estimate: vF.estimate || null,
      deal: vF.deal || null,
      links: vF.links.filter((s) => s.trim()),
      note: vF.note || null,
      status: vF.status,
      moveTo: vF.moveTo ? Number(vF.moveTo) : null,
      split: bJoint && vF.bOwnSplit ? { [String(vMe.UserId)]: Number(vF.myPct), [String(vPartner.UserId)]: 100 - Number(vF.myPct) } : null,
    }
    try {
      if (vNode) await apiFetch(`/goals/items/${vNode.ItemId}`, { sMethod: 'PUT', vBody })
      else await apiFetch(`/goals/${vData.GoalId}/items`, { sMethod: 'POST', vBody })
      toast.success(t('saved'))
      onSaved()
    } catch (vErr) {
      setErr(vErr.message)
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    setErr('')
    try {
      await apiFetch(`/goals/items/${vNode.ItemId}`, { sMethod: 'DELETE' })
      toast.success(t('deleted'))
      onSaved()
    } catch (vErr) {
      setErr(vErr.message)
      setAskDel(false)
      setBusy(false)
    }
  }

  const sTitle = `${vNode ? t('edit') : t('add')} ${t(vKIND[sKind]).toLowerCase()}`
  return (
    <Sheet sTitle={sTitle} onClose={onClose} sWidth="sm:max-w-xl" bStatic>
      <form onSubmit={save} noValidate className="space-y-3">
        <FormField sLabel={t('name')} value={vF.name} onChange={set('name')} maxLength={80} autoFocus />
        {sKind === 'GROUP' && <p className="-mt-1 text-xs text-muted">{t('groupNameHint')}</p>}
        {(sKind === 'GROUP' || vF.jenis) && (
          <FormField sLabel={t('jenisOptional')} value={vF.jenis} onChange={set('jenis')} maxLength={40} sHint={t('jenisHint')} />
        )}
        {vNode && sKind !== 'POS' && aMove.length > 0 && (
          <label className="block">
            <span className="text-sm font-medium text-body">{t('moveTo')}</span>
            <SmartSelect value={vF.moveTo} onChange={set('moveTo')} className="mt-1 w-full input">
              <option value="">{t('stayIn', { path: sParentPath })}</option>
              {aMove.map((n) => (
                <option key={n.ItemId} value={n.ItemId}>{n.Path}</option>
              ))}
            </SmartSelect>
            {sKind === 'GROUP' && !bHasKids && <span className="mt-1 block text-xs text-muted">{t('moveGroupBecomesItem')}</span>}
          </label>
        )}
        {bHasKids ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl border border-line bg-sunken/60 px-3 py-2.5 text-sm">
              <span>
                <span className="text-muted">{t('kidsTotalAuto')}</span>
                <span className="block text-xs text-muted">{t('kidsTotalSub')}</span>
              </span>
              <b className="tabular-nums text-heading">{formatRp(nKids)}</b>
            </div>
            <MoneyInput sLabel={t('envelopeLimit')} sValue={vF.budget} onChange={set('budget')} />
            {nBudget > 0 && nBudget < nKids && (
              <p className="text-xs text-warning">
                ⚠ {t('envelopeBelow', { kids: formatRp(nKids) })}{' '}
                <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => set('budget')('')}>
                  {t('clearLimit')}
                </button>
              </p>
            )}
            <p className="text-xs text-muted">{t('envelopeLimitHint')}</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <MoneyInput sLabel={bItemLeaf ? `${t('itemBudget')} *` : t('budgetOptional')} sValue={vF.budget} onChange={set('budget')} />
              {bNeedBudget && vF.name.trim() && <p className="mt-1 text-xs text-warning">{t('budgetRequiredHint')}</p>}
            </div>
            <MoneyInput sLabel={t('itemEstimate')} sValue={vF.estimate} onChange={set('estimate')} />
            <MoneyInput sLabel={t('itemDeal')} sValue={vF.deal} onChange={set('deal')} />
          </div>
        )}
        {!bHasKids && <p className="-mt-1 text-xs text-muted">{sKind === 'ITEM' ? t('itemPriceHint') : t('posBudgetOptionalHint')}</p>}

        {(
          <div className="space-y-2">
            <span className="text-sm font-medium text-body">{t('itemLinks')}</span>
            {vF.links.map((s, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={s}
                  onChange={(e) => setF((o) => ({ ...o, links: o.links.map((x, j) => (j === i ? e.target.value : x)) }))}
                  placeholder="https://shopee.co.id/…"
                  className="input min-w-0 flex-1"
                />
                {vF.links.length > 1 && (
                  <button type="button" className="btn btn-sm" onClick={() => setF((o) => ({ ...o, links: o.links.filter((_, j) => j !== i) }))}>
                    ✕
                  </button>
                )}
              </div>
            ))}
            {vF.links.length < 5 && (
              <button type="button" className="text-sm font-semibold text-link hover:underline" onClick={() => setF((o) => ({ ...o, links: [...o.links, ''] }))}>
                + {t('addLink')}
              </button>
            )}
          </div>
        )}

        {!bHasKids && (
          <label className="block">
            <span className="text-sm font-medium text-body">{t('status')}</span>
            <SmartSelect value={vF.status} onChange={set('status')} className="mt-1 w-full input">
              <option value="PLAN">{t('itemStatusPlan')}</option>
              <option value="DONE">{t('itemStatusDone')}</option>
              <option value="CANCELLED">{t('itemStatusCancelled')}</option>
            </SmartSelect>
          </label>
        )}

        {bJoint && (
          <div className="rounded-xl border border-line p-3 text-sm">
            <span className="font-medium text-body">{t('paidByWho')}</span>
            <div className="seg mt-2 flex w-full" role="group">
              <button type="button" className="flex-1" aria-pressed={!vF.bOwnSplit} onClick={() => setF((o) => ({ ...o, bOwnSplit: false }))}>
                {t('splitInherit')}
              </button>
              <button type="button" className="flex-1" aria-pressed={vF.bOwnSplit} onClick={() => setF((o) => ({ ...o, bOwnSplit: true }))}>
                {t('splitCustom')}
              </button>
            </div>
            {vF.bOwnSplit ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span>{vMe.Name}</span>
                <input type="number" min={0} max={100} value={vF.myPct} onChange={(e) => set('myPct')(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="input input-sm w-20" />
                <span>% · {vPartner.Name} {100 - Number(vF.myPct)}%</span>
                <span className="flex gap-1">
                  {[100, 50, 0].map((n) => (
                    <button key={n} type="button" className="chip" onClick={() => set('myPct')(n)}>
                      {n === 100 ? `${vMe.Name} 100%` : n === 0 ? `${vPartner.Name} 100%` : '50/50'}
                    </button>
                  ))}
                </span>
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">
                {t('splitNow', { split: vData.People.map((p) => `${p.Name} ${vEff[String(p.UserId)] ?? p.DefaultPct}%`).join(' / ') })}
              </p>
            )}
          </div>
        )}

        <FormField sLabel={t('noteOptional')} value={vF.note} onChange={set('note')} maxLength={300} />
        <Notice>{sErr}</Notice>
        {bAskDel && (
          <div className="rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-danger">
            {bHasKids ? t('deleteNodeWithKids', { n: vNode.Children.length }) : t('deleteNodeConfirm')}
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn btn-danger btn-sm" disabled={bBusy} onClick={remove}>{t('delete')}</button>
              <button type="button" className="btn btn-sm" onClick={() => setAskDel(false)}>{t('cancel')}</button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={bBusy || !vF.name.trim() || bNeedBudget}>{bBusy ? t('saving') : t('save')}</button>
          <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          {vNode && !bAskDel && (
            <button type="button" className="btn btn-danger-outline ml-auto" onClick={() => setAskDel(true)}>{t('delete')}</button>
          )}
        </div>
      </form>
    </Sheet>
  )
}
