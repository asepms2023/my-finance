// =========================
// MYFFAFIN006 - WALLETS & ACCOUNTS
// Dompet milik sendiri: tambah/ubah/arsip. Dompet pasangan: hanya lihat.
// =========================
import Sheet from '../../shared/Sheet.jsx'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { formatRp } from '../../shared/money.js'
import { fmtDate } from '../../shared/dates.js'
import { Note } from '../../shared/Explain.jsx'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'
import WalletForm from './WalletForm.jsx'
import { useConfirm } from '../../shared/useConfirm.jsx'
import { vEMPTY, vTYPE } from './walletTypes.js'
import { t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { useReloadOnLang } from '../../shared/events.js'

function SummaryCard({ sTitle, vSummary }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-muted">{sTitle}</p>
      <p className="mt-1 text-xl font-bold text-heading">{formatRp(vSummary.Liquid)}</p>
      <p className="text-xs text-muted">{t('cashBankEWallet')}</p>
      {vSummary.Reserved > 0 && (
        <p className="mt-1 text-xs text-muted">
          {t('incl')} {formatRp(vSummary.Reserved)} {t('keptForSavingsGoalsFree')} {formatRp(vSummary.Liquid - vSummary.Reserved)}
        </p>
      )}
      {vSummary.CreditDebt > 0 && (
        <p className="mt-2 text-sm text-danger">{t('creditCardDebt')} {formatRp(vSummary.CreditDebt)}</p>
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
          <span className="font-semibold text-ink">{vW.Name}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vT.sCls}`}>{vT.sLabel}</span>
          {vW.Status === 'ARCHIVED' && (
            <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{t('archived')}</span>
          )}
          {vW.IsSavings && (
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{t('savings')}</span>
          )}
          {vW.OverLimit && (
            <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">{t('overLimit')}</span>
          )}
        </div>
        <p className="text-xs text-muted">
          {t('opened')} {fmtDate(vW.OpenDate)} {t('initial')} {formatRp(vW.InitialBalance)}
          {vW.Balance !== vW.InitialBalance && (
            <span className={vW.Balance > vW.InitialBalance ? 'text-success' : 'text-danger'}>
              {' '}
              ({formatRp(vW.Balance - vW.InitialBalance, { bSign: true })} {t('sinceOpen')}
            </span>
          )}
          {vW.Type === 'CREDIT' && vW.CreditLimit !== null && t('limitV1', { v1: formatRp(vW.CreditLimit) })}
          {vW.Type === 'CREDIT' && vW.DueDay && t('dueDayDueday', { dueDay: vW.DueDay })}
        </p>
      </div>
      {/* kolom saldo dibatasi lebarnya supaya keterangan di kiri tidak terjepit di HP kecil */}
      <span className="max-w-[48%] shrink-0 text-right">
        <span className={`block font-semibold ${vW.Balance < 0 ? 'text-danger' : 'text-ink'}`}>{formatRp(vW.Balance)}</span>
        {vW.Reserved !== 0 && (
          <span className={`block text-xs ${vW.Free < 0 ? 'text-danger' : 'text-muted'}`}>
            {formatRp(vW.Reserved)} {t('forGoalsFree')} {formatRp(vW.Free)}
          </span>
        )}
      </span>
      {vW.Type === 'CREDIT' && vW.AvailableLimit !== null && (
        <div className="w-full max-w-sm text-xs">
          <p className="flex justify-between gap-3 text-muted">
            <span>{t('cardBillUnpaid')}</span>
            <span className="whitespace-nowrap">{formatRp(Math.max(0, -vW.Balance))}</span>
          </p>
          {vW.InstallBlocked > 0 && (
            <p className="flex justify-between gap-3 text-muted">
              <span>{t('cardInstallHeld', { n: vW.InstallCount })}</span>
              <span className="whitespace-nowrap">{formatRp(vW.InstallBlocked)}</span>
            </p>
          )}
          <p className={`flex justify-between gap-3 font-semibold ${vW.AvailableLimit < 0 ? 'text-danger' : 'text-body'}`}>
            <span>{t('cardAvailable')}</span>
            <span className="whitespace-nowrap">{formatRp(vW.AvailableLimit)}</span>
          </p>
          <Note className="mt-0.5 text-xs text-muted" sTitle={t('howToRead')} ex={t('cardAvailableEx')}>{t('cardAvailableHint')}</Note>
        </div>
      )}
      {vW.CanEdit && (
        <div className="flex w-full justify-end gap-3 text-sm sm:w-auto">
          {vW.Status === 'ACTIVE' ? (
            <>
              <button type="button" onClick={onEdit} className="text-link hover:underline">
                {t('edit')}
              </button>
              <button type="button" onClick={onArchive} className="text-muted hover:underline">
                {t('archive')}
              </button>
            </>
          ) : (
            <button type="button" onClick={onRestore} className="text-link hover:underline">
              {t('restore')}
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
  const [bArchived, setArchived] = useSticky('wallets.archived', false)
  const [vEditing, setEditing] = useState(null) // null | 'new' | wallet
  const [ask, confirmNode] = useConfirm()

  const load = useCallback(() => {
    apiFetch(`/wallets?includeArchived=${bArchived}`).then(setData).catch((vErr) => setError(vErr.message))
  }, [bArchived])

  useEffect(load, [load])
  useReloadOnLang(load)

  async function changeStatus(vW, sAction) {
    if (sAction === 'archive' && !(await ask({ sTitle: t('walletArchiveT', { name: vW.Name }), sBody: t('walletArchiveB'), sOk: t('archive') }))) return
    try {
      await apiFetch(`/wallets/${vW.WalletId}/${sAction}`, { sMethod: 'POST' })
      toast.success(sAction === 'archive' ? t('nameArchived', { name: vW.Name }) : t('nameRestored', { name: vW.Name }))
      load()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">{t('loadingWallets')}</p>

  const onSaved = () => {
    setEditing(null)
    load()
  }

  return (
    <div className="page">
      {!vData.GoLive && (
        <div className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
          {t('setTheGoLiveDateFirst2')}{' '}
          <Link to="/settings" className="font-semibold underline">
            {t('usersSettingsInitialSetup')}
          </Link>
          {t('walletsOpenOnThatDate')}
        </div>
      )}
      {vData.UnlinkedCardInstallments > 0 && (
        <div className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
          {t('cardUnlinkedWarn', { n: vData.UnlinkedCardInstallments })}{' '}
          <Link to="/installments" className="font-semibold underline">{t('cardPickNow')}</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <SummaryCard sTitle={t('myMoney')} vSummary={vData.MySummary} />
        {vData.Partner.Name && <SummaryCard sTitle={t('nameSMoney', { name: vData.Partner.Name })} vSummary={vData.Partner.Summary} />}
      </div>

      <Collapsible
        sTitle={t('myWallets2')}
        sSub={t('lengthWalletS', { length: vData.Mine.length })}
        bForceOpen={vEditing !== null}
        aside={
          vData.GoLive &&
          vEditing === null && (
            <button type="button" onClick={() => setEditing('new')} className="btn btn-primary btn-sm">
              {t('addWallet2')}
            </button>
          )
        }
      >
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={bArchived} onChange={(e) => setArchived(e.target.checked)} />
          {t('showArchived')}
        </label>

        {vEditing === 'new' && (
          <Sheet sTitle={t('sheetNewWallet')} onClose={() => setEditing(null)} sWidth="sm:max-w-xl" bStatic>
            <WalletForm
              vInitial={vEMPTY}
              sGoLive={vData.GoLive}
              bSetupDone={vData.SetupDone}
              onSaved={onSaved}
              onCancel={() => setEditing(null)}
            />
          </Sheet>
        )}

        {vData.Mine.length === 0 && vEditing !== 'new' && (
          <p className="mt-3 text-sm text-muted">{t('noWalletsYetAddYourBank')}</p>
        )}
        <PagedList
          aItems={vData.Mine}
          sTag="ul"
          className="mt-2 divide-y divide-line"
          renderItem={(vW) =>
            vEditing?.WalletId === vW.WalletId ? (
              <Sheet key={vW.WalletId} sTitle={t('sheetEditWallet')} onClose={() => setEditing(null)} sWidth="sm:max-w-xl" bStatic>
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
              </Sheet>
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
        <Collapsible sTitle={t('nameSWallets', { name: vData.Partner.Name })} sSub={t('viewOnlyLengthWalletS', { length: vData.Partner.Wallets.length })}>
          <PagedList
            aItems={vData.Partner.Wallets}
            sTag="ul"
            sEmpty={t('noWalletsYet')}
            className="divide-y divide-line"
            renderItem={(vW) => <WalletRow key={vW.WalletId} vW={vW} />}
          />
        </Collapsible>
      )}
      {confirmNode}
    </div>
  )
}
