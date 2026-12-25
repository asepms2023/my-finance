// =========================
// MYFFAFIN004 - INSTALLMENTS & BILLS
// Tab Bills: tagihan per periode (Confirm FLAT/ADJUSTMENT, Pay). Tab Contracts: kontrak cicilan.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import FilterBar from '../../shared/FilterBar.jsx'
import { textMatch } from '../../shared/filterUtils.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import useFocusTarget from '../../shared/useFocusTarget.js'
import BillRow from './BillRow.jsx'
import ContractCard from './ContractCard.jsx'
import ContractForm from './ContractForm.jsx'
import Segmented from '../../shared/Segmented.jsx'
import { t } from '../../i18n/index.js'

function Card({ sLabel, sValue, sCls = 'text-heading', sHint }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">{sLabel}</p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{sValue}</p>
      {sHint && <p className="text-xs text-faint">{sHint}</p>}
    </div>
  )
}

export default function InstallmentsPage() {
  const [sTab, setTab] = useState('bills')
  const [sOwner, setOwner] = useState('me')
  const [vParams] = useSearchParams()
  const [sPeriod, setPeriod] = useState(vParams.get('period') || '')
  const [bClosed, setClosed] = useState(false)
  const [vBills, setBills] = useState(null)
  const [vContracts, setContracts] = useState(null)
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')
  const [bAdding, setAdding] = useState(false)
  const [sText, setText] = useState('')
  const [sBillStat, setBillStat] = useState('')

  const load = useCallback(() => {
    const sQ = new URLSearchParams({ owner: sOwner })
    if (sPeriod) sQ.set('period', sPeriod)
    apiFetch(`/installments/bills?${sQ}`).then(setBills).catch((e) => setError(e.message))
    apiFetch(`/installments?owner=${sOwner}&includeClosed=${bClosed}`).then(setContracts).catch((e) => setError(e.message))
    apiFetch('/installments/options').then(setOptions).catch(() => {})
  }, [sOwner, sPeriod, bClosed])

  useEffect(load, [load])
  useFocusTarget(Boolean(vBills && vContracts && vOptions))

  if (sError) return <Notice>{sError}</Notice>
  if (!vBills || !vContracts || !vOptions) return <p className="text-sm text-muted">{t('loading')}</p>

  const bMine = vBills.Owner === 'me'
  // Filter: cari provider + status tagihan
  const vSTAT = {
    UNPAID: (b) => b.Status === 'ACTIVE' && b.PayStatus !== 'PAID',
    OVERDUE: (b) => Boolean(b.Overdue),
    DUESOON: (b) => Boolean(b.DueSoon) && !b.Overdue,
    PAID: (b) => b.PayStatus === 'PAID',
  }
  const aBills = vBills.Bills.filter((b) => (!sBillStat || vSTAT[sBillStat](b)) && textMatch(sText, [b.Provider, b.Amount]))
  const aContracts = vContracts.Contracts.filter((c) => textMatch(sText, [c.Provider, c.LiabType]))
  const bFocus = Boolean(vParams.get('focus')) // dibuka dari link Overview -> tampilkan semua agar tagihannya terlihat
  const vS = vBills.Summary

  return (
    <div className="page">
      {!vOptions.GoLive && (
        <Notice sType="warn">
          {t('setTheGoLiveDateFirst')}
          <Link to="/settings" className="underline">
            {t('initialSetup')}
          </Link>
          ).
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Segmented aOptions={[['bills', t('bills')], ['contracts', t('contracts')]]} sValue={sTab} onChange={(k) => setTab(k)} />
        {vBills.PartnerName && (
          <Segmented aOptions={[['me', t('me')], ['partner', vBills.PartnerName]]} sValue={sOwner} onChange={(k) => (setOwner(k), setAdding(false))} />
        )}
        {sTab === 'bills' && <PeriodSelect aPeriods={vBills.Periods} sValue={vBills.Period} onChange={setPeriod} />}
        {sTab === 'contracts' && (
          <label className="flex items-center gap-1 text-sm text-muted">
            <input type="checkbox" checked={bClosed} onChange={(e) => setClosed(e.target.checked)} /> {t('showClosed')}
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card
          sLabel={t('billsCountedThisPeriod')}
          sValue={formatRp(vS.DebtPlan)}
          sHint={t('earlyPaymentsCountWhenPaidBuffer')}
        />
        <Card sLabel={t('stillToPayShown')} sValue={formatRp(vS.Unpaid)} sCls="text-warning" />
        <Card sLabel={t('totalInstallmentDebt')} sValue={formatRp(vS.DebtOutstanding)} sCls="text-danger" />
        <Card
          sLabel={t('overdueDue3Days')}
          sValue={`${vS.Overdue} / ${vS.DueSoon}`}
          sCls={vS.Overdue > 0 ? 'text-danger' : 'text-heading'}
        />
      </div>

      {sTab === 'bills' && (
        <Collapsible
          sTitle={bMine ? t('myBills') : t('partnernameSBillsViewOnly', { partnerName: vBills.PartnerName })}
          sSub={t('lengthBillS', { length: vBills.Bills.length })}
          bForceOpen={bFocus}
        >
          <p className="text-xs text-muted">
            {t('confirmSetsThisMonthSAmount')}
          </p>
          {vBills.Bills.length > 0 && (
            <FilterBar
              sText={sText}
              onText={setText}
              sPlaceholder={t('searchProviderEGBlibli')}
              nShown={aBills.length}
              nTotal={vBills.Bills.length}
              aSelects={[
                {
                  sKey: 'status',
                  sLabel: t('status'),
                  sValue: sBillStat,
                  onChange: setBillStat,
                  aOptions: [
                    ['UNPAID', t('notPaidYet')],
                    ['OVERDUE', t('overdue')],
                    ['DUESOON', t('dueSoon')],
                    ['PAID', t('paid')],
                  ],
                },
              ]}
            />
          )}
          {vBills.Bills.length > 0 && aBills.length === 0 && <p className="mt-3 text-sm text-muted">{t('noBillsMatchTheFilter')}</p>}
          <PagedList
            aItems={aBills}
            sTag="ul"
            sEmpty={t('noBillsInThisPeriod')}
            sResetKey={`${sOwner}-${vBills.Period}`}
            bStartAll={bFocus}
            className="mt-2 divide-y divide-line"
            renderItem={(b) => <BillRow key={b.ScheduleId} vBill={b} aWallets={vOptions.Wallets} onChanged={load} />}
          />
        </Collapsible>
      )}

      {sTab === 'contracts' && (
        <Collapsible
          sTitle={bMine ? t('myInstallments') : t('partnernameSInstallmentsViewOnly', { partnerName: vContracts.PartnerName })}
          sSub={t('lengthInstallmentS', { length: vContracts.Contracts.length })}
          bForceOpen={bAdding}
          aside={
            bMine &&
            vOptions.GoLive &&
            !bAdding && (
              <button type="button" onClick={() => setAdding(true)} className="btn btn-primary btn-sm">
                {t('addInstallment2')}
              </button>
            )
          }
        >
          <p className="mb-3 text-xs text-muted">
            {t('paylaterLoansAndCardInstallmentsNormal')}
          </p>
          {bAdding && (
            <ContractForm vOptions={vOptions} onSaved={() => (setAdding(false), load())} onCancel={() => setAdding(false)} />
          )}
          {vContracts.Contracts.length === 0 && !bAdding && <p className="text-sm text-muted">{t('noInstallments')}</p>}
          {vContracts.Contracts.length > 0 && (
            <FilterBar
              sText={sText}
              onText={setText}
              sPlaceholder={t('searchProviderEGBaf')}
              nShown={aContracts.length}
              nTotal={vContracts.Contracts.length}
            />
          )}
          <PagedList
            aItems={aContracts}
            sResetKey={sOwner}
            className="mt-3 space-y-3"
            renderItem={(c) => <ContractCard key={c.InstallmentId} vC={c} vOptions={vOptions} onChanged={load} />}
          />
        </Collapsible>
      )}
    </div>
  )
}
