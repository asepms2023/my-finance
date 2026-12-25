// =========================
// MYFFAFIN006 - WALLETS & ACCOUNTS
// Dompet milik sendiri: tambah/ubah/arsip. Dompet pasangan: hanya lihat.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { formatRp } from '../../shared/money.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'
import WalletForm from './WalletForm.jsx'
import { vEMPTY, vTYPE } from './walletTypes.js'

function SummaryCard({ sTitle, vSummary }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-muted">{sTitle}</p>
      <p className="mt-1 text-xl font-bold text-heading">{formatRp(vSummary.Liquid)}</p>
      <p className="text-xs text-muted">Cash + bank / e-wallet</p>
      {vSummary.Reserved > 0 && (
        <p className="mt-1 text-xs text-muted">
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
          <span className="font-medium text-ink">{vW.Name}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vT.sCls}`}>{vT.sLabel}</span>
          {vW.Status === 'ARCHIVED' && (
            <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">Archived</span>
          )}
          {vW.IsSavings && (
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">Savings</span>
          )}
          {vW.OverLimit && (
            <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">Over limit</span>
          )}
        </div>
        <p className="text-xs text-muted">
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
        <span className={`block font-semibold ${vW.Balance < 0 ? 'text-danger' : 'text-ink'}`}>{formatRp(vW.Balance)}</span>
        {vW.Reserved !== 0 && (
          <span className={`block text-xs ${vW.Free < 0 ? 'text-danger' : 'text-muted'}`}>
            {formatRp(vW.Reserved)} for goals · free {formatRp(vW.Free)}
          </span>
        )}
      </span>
      {vW.CanEdit && (
        <div className="flex w-full justify-end gap-3 text-sm sm:w-auto">
          {vW.Status === 'ACTIVE' ? (
            <>
              <button type="button" onClick={onEdit} className="text-link hover:underline">
                Edit
              </button>
              <button type="button" onClick={onArchive} className="text-muted hover:underline">
                Archive
              </button>
            </>
          ) : (
            <button type="button" onClick={onRestore} className="text-link hover:underline">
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
  if (!vData) return <p className="text-sm text-muted">Loading wallets…</p>

  const onSaved = () => {
    setEditing(null)
    load()
  }

  return (
    <div className="page">
      {!vData.GoLive && (
        <div className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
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
            <button type="button" onClick={() => setEditing('new')} className="btn btn-primary btn-sm">
              + Add wallet
            </button>
          )
        }
      >
        <label className="flex items-center gap-2 text-sm text-muted">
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
          <p className="mt-3 text-sm text-muted">No wallets yet. Add your bank accounts, e-wallets, cash and credit cards.</p>
        )}
        <PagedList
          aItems={vData.Mine}
          sTag="ul"
          className="mt-2 divide-y divide-line"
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
            className="divide-y divide-line"
            renderItem={(vW) => <WalletRow key={vW.WalletId} vW={vW} />}
          />
        </Collapsible>
      )}
    </div>
  )
}
