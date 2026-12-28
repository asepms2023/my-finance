// =========================
// INITIAL SETUP (BRD 6.10): 1 go-live, 2 dompet & saldo awal, 3 ringkasan 3 periode, 4 cicilan berjalan,
// 5 goal yang sudah berjalan, 6 Finish Setup
// =========================
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { usePaged } from '../../shared/Collapsible.jsx'
import FinishSetup, { FinishInfo } from './FinishSetup.jsx'
import Icon from '../../shared/Icon.jsx'
import { t } from '../../i18n/index.js'
import { fmtDate } from '../../shared/dates.js'

function Step({ nNo, sTitle, bDone, children }) {
  return (
    <div className="border-l-2 border-line pb-5 pl-4 last:pb-0">
      <div className="-ml-[1.6rem] flex items-center gap-2">
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
            bDone ? 'bg-success text-white' : 'bg-line-strong text-muted'
          }`}
        >
          {bDone ? <Icon sName="check" className="h-3.5 w-3.5" /> : nNo}
        </span>
        <h4 className="font-semibold text-ink">{sTitle}</h4>
      </div>
      <div className="mt-2">{children}</div>
    </div>
  )
}

function HistoryForm({ aHistory, onSaved }) {
  const toast = useToast()
  const [vRows, setRows] = useState(() =>
    Object.fromEntries(
      aHistory.map((h) => [
        h.Code,
        {
          income: h.Mine ? String(h.Mine.Income) : '',
          routineExpense: h.Mine ? String(h.Mine.RoutineExpense) : '',
          partnerNet: h.Mine ? String(h.Mine.PartnerNet) : '',
        },
      ]),
    ),
  )
  const [bBusy, setBusy] = useState(false)
  const set = (sCode, sKey) => (sVal) => setRows((v) => ({ ...v, [sCode]: { ...v[sCode], [sKey]: sVal } }))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vData = await apiFetch('/setup/history', {
        sMethod: 'PUT',
        vBody: {
          rows: aHistory
            .filter((h) => h.Editable)
            .map((h) => ({
              periodCode: h.Code,
              // kosong = tidak diisi (bukan 0); ketiganya kosong -> ringkasan periode itu dihapus
              income: vRows[h.Code].income || null,
              routineExpense: vRows[h.Code].routineExpense || null,
              partnerNet: vRows[h.Code].partnerNet || null,
            })),
        },
      })
      toast.success(t('historySaved'))
      onSaved(vData)
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
        <li>{t('eachPeriodRunsFromItsStart')}</li>
        <li>
          <b>{t('routineExpenseExcludesInstallmentPaylaterPayments')}</b>{t('ifYourExcelTotalIncludesThem')}
        </li>
        <li>{t('partnerTransferNetPositiveIfYou')}</li>
        <li>{t('leaveAllThreeFieldsOfA')}</li>
      </ul>
      {aHistory.map((h) => (
        <fieldset key={h.Code} disabled={!h.Editable} className="rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold text-heading">
            {h.Label} <span className="font-normal text-muted">({h.Start} → {h.End})</span>
            {h.PartnerFilled && <span className="ml-2 text-xs font-normal text-success">{t('partnerFilled')}</span>}
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <MoneyInput sLabel={t('totalIncome')} sValue={vRows[h.Code].income} onChange={set(h.Code, 'income')} />
            <MoneyInput
              sLabel={t('routineExpense')}
              sValue={vRows[h.Code].routineExpense}
              onChange={set(h.Code, 'routineExpense')}
            />
            <MoneyInput
              sLabel={t('partnerTransferNet')}
              bAllowNegative
              sValue={vRows[h.Code].partnerNet}
              onChange={set(h.Code, 'partnerNet')}
              sHint={vRows[h.Code].partnerNet ? formatRp(vRows[h.Code].partnerNet, { bSign: true }) : ''}
            />
          </div>
        </fieldset>
      ))}
      <button
        type="submit"
        disabled={bBusy}
        className="btn btn-primary"
      >
        {bBusy ? t('saving') : t('saveHistory')}
      </button>
    </form>
  )
}

export default function InitialSetup({ GoLiveForm, nVersion, bSummaryOnly = false, bUseHistory = true }) {
  const [vSetup, setSetup] = useState(null)
  const [nLocal, setLocal] = useState(0)

  useEffect(() => {
    apiFetch('/setup').then(setSetup).catch(() => {})
  }, [nVersion, nLocal])

  if (!vSetup) return <p className="text-sm text-muted">{t('loading')}</p>

  const bHistoryDone = vSetup.History.length > 0 && vSetup.History.every((h) => h.Mine)

  // Setup sudah selesai: yang tersisa hanya ringkasan sebelum go-live (bisa dikoreksi selama masih di jendela 3 periode)
  if (bSummaryOnly) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">
          {t('goLive')} <b>{fmtDate(vSetup.GoLive)}</b>{t('theseRoughTotalsOfThePeriods')}{' '}
          {bUseHistory ? (
            <b>{t('usedInAverages')}</b>
          ) : (
            <b className="text-warning">{t('notUsedInAverages')}</b>
          )}{' '}
          {t('paylaterAdvisorSmartSavingsEmergencyFund')}
        </p>
        <HistoryForm
          key={`${vSetup.GoLive}-${nLocal}`}
          aHistory={vSetup.History}
          onSaved={(vData) => {
            setSetup(vData)
            setLocal((n) => n + 1)
          }}
        />
      </div>
    )
  }

  // 6 langkah ditampilkan 3-3 (Show more = semua); tombol Finish Setup selalu terlihat di bawah
  const aSteps = [
    { n: 1, t: t('goLiveDate2'), d: !!vSetup.GoLive, c: GoLiveForm },
    {
      n: 2,
      t: t('walletsOpeningBalances'),
      d: vSetup.Wallets.Mine > 0,
      c: !vSetup.GoLive ? (
        <p className="text-sm text-muted">{t('setTheGoLiveDateFirst3')}</p>
      ) : (
        <p className="text-sm text-muted">
          {t('youHave')} <b>{vSetup.Wallets.Mine}</b> {t('walletS')}
          {vSetup.PartnerName && (
            <>
              , {vSetup.PartnerName} {t('has')} <b>{vSetup.Wallets.Partner}</b>
            </>
          )}
          {t('enterTheRealBalanceOfEvery')} {fmtDate(vSetup.GoLive)}.{' '}
          <Link to="/wallets" className="font-semibold text-link hover:underline">
            {t('openWallets')}
          </Link>
        </p>
      ),
    },
    {
      n: 3,
      t: t('summaryOfThe3PeriodsBefore'),
      d: bHistoryDone,
      c: !vSetup.GoLive ? (
        <p className="text-sm text-muted">{t('setTheGoLiveDateFirst3')}</p>
      ) : (
        <HistoryForm
          key={`${vSetup.GoLive}-${nLocal}`}
          aHistory={vSetup.History}
          onSaved={(vData) => {
            setSetup(vData)
            setLocal((n) => n + 1)
          }}
        />
      ),
    },
    {
      n: 4,
      t: t('installmentsAlreadyRunning'),
      d: vSetup.Installments?.Mine > 0,
      c: !vSetup.GoLive ? (
        <p className="text-sm text-muted">{t('setTheGoLiveDateFirst3')}</p>
      ) : (
        <p className="text-sm text-muted">
          {t('youHave')} <b>{vSetup.Installments?.Mine ?? 0}</b> {t('installmentSAddEveryPaylaterLoan')}{' '}
          <Link to="/installments" className="font-semibold text-link hover:underline">
            {t('openInstallments')}
          </Link>
        </p>
      ),
    },
    {
      n: 5,
      t: t('savingsGoalsAlreadyRunningOptional'),
      d: vSetup.Goals?.Mine > 0,
      c: (
        <p className="text-sm text-muted">
          {t('youHave')} <b>{vSetup.Goals?.Mine ?? 0}</b> {t('goalSPersonalJointWhenCreating')}{' '}
          <Link to="/savings" className="font-semibold text-link hover:underline">
            {t('openSavingsGoals')}
          </Link>
        </p>
      ),
    },
    { n: 6, t: t('finishSetup'), d: vSetup.SetupDone, c: <FinishInfo vSetup={vSetup} /> },
  ]
  return <StepList aSteps={aSteps} vSetup={vSetup} onDone={(vData) => (setSetup(vData), setLocal((n) => n + 1))} />
}

function StepList({ aSteps, vSetup, onDone }) {
  const { aPage, footer } = usePaged(aSteps, 3)
  return (
    <div>
      <div className="pl-3">
        {aPage.map((x) => (
          <Step key={x.n} nNo={x.n} sTitle={x.t} bDone={x.d}>
            {x.c}
          </Step>
        ))}
      </div>
      {footer}
      <div className="mt-4 rounded-xl bg-sunken p-3">
        <FinishSetup vSetup={vSetup} onDone={onDone} />
      </div>
    </div>
  )
}
