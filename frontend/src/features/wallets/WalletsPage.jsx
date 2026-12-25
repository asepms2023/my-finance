// =========================
// MYFFAFIN006 - WALLETS & ACCOUNTS
// Dompet milik sendiri: tambah/ubah/arsip. Dompet pasangan: hanya lihat.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'

const vTYPE = {
  CASH: { sLabel: 'Cash', sCls: 'bg-emerald-50 text-success' },
  CASHLESS: { sLabel: 'Bank / E-wallet', sCls: 'bg-blue-50 text-accent' },
  CREDIT: { sLabel: 'Credit card', sCls: 'bg-amber-50 text-warning' },
}

const vEMPTY = { name: '', type: 'CASHLESS', initialBalance: '', creditLimit: '', dueDay: '', isSavings: false }

function WalletForm({ vInitial, iWalletId, bHasActivity, sGoLive, bSetupDone, onSaved, onCancel }) {
  const toast = useToast()
  const [vForm, setForm] = useState(vInitial)
  const [bBusy, setBusy] = useState(false)
  const bCredit = vForm.type === 'CREDIT'
  const set = (sKey) => (vVal) => setForm((v) => ({ ...v, [sKey]: vVal?.target ? vVal.target.value : vVal }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    let sInit = vForm.initialBalance || '0'
    // Kartu kredit: user mengisi tagihan berjalan sebagai angka positif, disimpan sebagai minus
    if (bCredit) sInit = String(-Math.abs(Number(sInit)))
    try {
      const vData = await apiFetch(iWalletId ? `/wallets/${iWalletId}` : '/wallets', {
        sMethod: iWalletId ? 'PUT' : 'POST',
        vBody: {
          name: vForm.name,
          type: vForm.type,
          initialBalance: sInit,
          creditLimit: bCredit && vForm.creditLimit ? vForm.creditLimit : null,
          dueDay: bCredit && vForm.dueDay ? Number(vForm.dueDay) : null,
          isSavings: !bCredit && Boolean(vForm.isSavings),
          openDate: vForm.openDate || null,
          reason: vForm.reason || null,
        },
      })
      toast.success(iWalletId ? 'Wallet updated' : 'Wallet created')
      onSaved(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <h4 className="font-semibold text-primary">{iWalletId ? 'Edit wallet' : 'Add wallet'}</h4>
      <FormField sLabel="Name" value={vForm.name} maxLength={40} onChange={set('name')} placeholder="e.g. BCA, GoPay, Cash" />
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Type</span>
        <select
          value={vForm.type}
          onChange={set('type')}
          disabled={bHasActivity}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 disabled:bg-slate-100"
        >
          <option value="CASHLESS">Bank / E-wallet</option>
          <option value="CASH">Cash</option>
          <option value="CREDIT">Credit card</option>
        </select>
      </label>
      <MoneyInput
        sLabel={bCredit ? 'Current unpaid bill' : 'Initial balance'}
        sValue={vForm.initialBalance}
        onChange={set('initialBalance')}
        sHint={
          bCredit
            ? 'Total card bill not yet paid on the open date (0 if none). Stored as debt.'
            : `Real balance on the open date${bSetupDone ? '' : ` (go-live ${sGoLive})`} — check your bank / e-wallet app.`
        }
      />
      {bHasActivity && vForm.initialBalance !== vInitial.initialBalance && (
        <FormField
          sLabel="Reason for correcting the initial balance"
          value={vForm.reason || ''}
          maxLength={200}
          onChange={set('reason')}
          sHint="This wallet already has transactions; every balance since the open date will change."
        />
      )}
      {bSetupDone && !iWalletId && (
        <FormField sLabel="Open date" type="date" value={vForm.openDate || ''} onChange={set('openDate')} />
      )}
      {bCredit && (
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput sLabel="Credit limit (optional)" sValue={vForm.creditLimit} onChange={set('creditLimit')} />
          <FormField
            sLabel="Payment due day"
            type="number"
            min={1}
            max={31}
            value={vForm.dueDay}
            onChange={set('dueDay')}
            placeholder="1-31"
          />
        </div>
      )}
      {!bCredit && (
        <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={Boolean(vForm.isSavings)}
            onChange={(e) => setForm((v) => ({ ...v, isSavings: e.target.checked }))}
          />
          <span>
            <span className="font-medium text-slate-800">Savings wallet</span>
            <span className="block text-xs text-slate-500">
              Hidden from expenses, split bills, installments and recurring expenses. Income (interest) and Bank Fee
              (admin fee) can still be recorded. Spend savings from Savings Goals → Withdraw → Spent.
            </span>
          </span>
        </label>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}

function SummaryCard({ sTitle, vSummary }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-500">{sTitle}</p>
      <p className="mt-1 text-xl font-bold text-primary">{formatRp(vSummary.Liquid)}</p>
      <p className="text-xs text-slate-500">Cash + bank / e-wallet</p>
      {vSummary.Reserved > 0 && (
        <p className="mt-1 text-xs text-slate-600">
          incl. {formatRp(vSummary.Reserved)} kept for savings goals · free {formatRp(vSummary.Liquid - vSummary.Reserved)}
        </p>
      )}
      {vSummary.CreditDebt > 0 && (
        <p className="mt-2 text-sm text-danger">Credit card debt: {formatRp(vSummary.CreditDebt)}</p>
      )}
    </div>
  )
}

function WalletRow({ vW, onEdit, onArchive, onRestore }) {
  const vT = vTYPE[vW.Type]
  return (
    <li className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-3 ${vW.Status === 'ARCHIVED' ? 'opacity-60' : ''}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-800">{vW.Name}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vT.sCls}`}>{vT.sLabel}</span>
          {vW.Status === 'ARCHIVED' && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Archived</span>
          )}
          {vW.IsSavings && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-success">Savings</span>
          )}
          {vW.OverLimit && (
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-danger">Over limit</span>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Opened {vW.OpenDate} · initial {formatRp(vW.InitialBalance)}
          {vW.Balance !== vW.InitialBalance && (
            <span className={vW.Balance > vW.InitialBalance ? 'text-success' : 'text-danger'}>
              {' '}
              ({formatRp(vW.Balance - vW.InitialBalance, { bSign: true })} since open)
            </span>
          )}
          {vW.Type === 'CREDIT' && vW.CreditLimit !== null && ` · limit ${formatRp(vW.CreditLimit)}`}
          {vW.Type === 'CREDIT' && vW.DueDay && ` · due day ${vW.DueDay}`}
        </p>
      </div>
      <span className="text-right">
        <span className={`block font-semibold ${vW.Balance < 0 ? 'text-danger' : 'text-slate-800'}`}>{formatRp(vW.Balance)}</span>
        {vW.Reserved !== 0 && (
          <span className={`block text-xs ${vW.Free < 0 ? 'text-danger' : 'text-slate-500'}`}>
            {formatRp(vW.Reserved)} for goals · free {formatRp(vW.Free)}
          </span>
        )}
      </span>
      {vW.CanEdit && (
        <div className="flex w-full justify-end gap-3 text-sm sm:w-auto">
          {vW.Status === 'ACTIVE' ? (
            <>
              <button type="button" onClick={onEdit} className="text-accent hover:underline">
                Edit
              </button>
              <button type="button" onClick={onArchive} className="text-slate-500 hover:underline">
                Archive
              </button>
            </>
          ) : (
            <button type="button" onClick={onRestore} className="text-accent hover:underline">
              Restore
            </button>
          )}
        </div>
      )}
    </li>
  )
}

export default function WalletsPage() {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [bArchived, setArchived] = useState(false)
  const [vEditing, setEditing] = useState(null) // null | 'new' | wallet

  const load = useCallback(() => {
    apiFetch(`/wallets?includeArchived=${bArchived}`).then(setData).catch((vErr) => setError(vErr.message))
  }, [bArchived])

  useEffect(load, [load])

  async function changeStatus(vW, sAction) {
    try {
      await apiFetch(`/wallets/${vW.WalletId}/${sAction}`, { sMethod: 'POST' })
      toast.success(sAction === 'archive' ? `${vW.Name} archived` : `${vW.Name} restored`)
      load()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading wallets…</p>

  const onSaved = () => {
    setEditing(null)
    load()
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!vData.GoLive && (
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-warning">
          Set the go-live date first in{' '}
          <Link to="/settings" className="font-semibold underline">
            Users &amp; Settings → Initial Setup
          </Link>
          . Wallets open on that date.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <SummaryCard sTitle="My money" vSummary={vData.MySummary} />
        {vData.Partner.Name && <SummaryCard sTitle={`${vData.Partner.Name}'s money`} vSummary={vData.Partner.Summary} />}
      </div>

      <Collapsible
        sTitle="My Wallets"
        sSub={`${vData.Mine.length} wallet(s)`}
        bForceOpen={vEditing !== null}
        aside={
          vData.GoLive &&
          vEditing === null && (
            <button type="button" onClick={() => setEditing('new')} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white">
              + Add wallet
            </button>
          )
        }
      >
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={bArchived} onChange={(e) => setArchived(e.target.checked)} />
          Show archived
        </label>

        {vEditing === 'new' && (
          <div className="mt-3">
            <WalletForm
              vInitial={vEMPTY}
              sGoLive={vData.GoLive}
              bSetupDone={vData.SetupDone}
              onSaved={onSaved}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}

        {vData.Mine.length === 0 && vEditing !== 'new' && (
          <p className="mt-3 text-sm text-slate-500">No wallets yet. Add your bank accounts, e-wallets, cash and credit cards.</p>
        )}
        <PagedList
          aItems={vData.Mine}
          sTag="ul"
          className="mt-2 divide-y divide-slate-100"
          renderItem={(vW) =>
            vEditing?.WalletId === vW.WalletId ? (
              <li key={vW.WalletId} className="py-3">
                <WalletForm
                  iWalletId={vW.WalletId}
                  bHasActivity={vW.HasActivity}
                  vInitial={{
                    name: vW.Name,
                    type: vW.Type,
                    initialBalance: String(vW.Type === 'CREDIT' ? Math.abs(vW.InitialBalance) : vW.InitialBalance),
                    creditLimit: vW.CreditLimit !== null ? String(vW.CreditLimit) : '',
                    dueDay: vW.DueDay ?? '',
                    isSavings: Boolean(vW.IsSavings),
                  }}
                  sGoLive={vData.GoLive}
                  bSetupDone={vData.SetupDone}
                  onSaved={onSaved}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <WalletRow
                key={vW.WalletId}
                vW={vW}
                onEdit={() => setEditing(vW)}
                onArchive={() => changeStatus(vW, 'archive')}
                onRestore={() => changeStatus(vW, 'restore')}
              />
            )
          }
        />
      </Collapsible>

      {vData.Partner.Name && (
        <Collapsible sTitle={`${vData.Partner.Name}'s Wallets`} sSub={`View only · ${vData.Partner.Wallets.length} wallet(s)`}>
          <PagedList
            aItems={vData.Partner.Wallets}
            sTag="ul"
            sEmpty="No wallets yet."
            className="divide-y divide-slate-100"
            renderItem={(vW) => <WalletRow key={vW.WalletId} vW={vW} />}
          />
        </Collapsible>
      )}
    </div>
  )
}
