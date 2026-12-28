// =========================
// MYFFAFIN003 - TRANSFERS
// SELF (antar-dompet sendiri, tarik tunai, bayar kartu kredit) & PARTNER (ke dompet pasangan)
// Transfer tidak diedit: Void lalu buat ulang. Penerima transfer PARTNER juga bisa Void.
// =========================
import Sheet from '../../shared/Sheet.jsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FilterBar from '../../shared/FilterBar.jsx'
import { countOptions, inSel, sortWith, textMatch } from '../../shared/filterUtils.js'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import useFocusTarget from '../../shared/useFocusTarget.js'
import VoidAction from '../../shared/VoidAction.jsx'
import SplitBalanceBanner from '../splits/SplitBalanceBanner.jsx'
import TransferForm from './TransferForm.jsx'
import { t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { useReloadOnLang } from '../../shared/events.js'
import { Note } from '../../shared/Explain.jsx'
import { codeLabel } from '../../shared/codeLabel.js'

const vTYPE = {
  SELF: 'bg-sunken text-muted',
  PARTNER: 'bg-info-soft text-link',
  SETTLE: 'bg-warning-soft text-warning',
}

export default function TransfersPage() {
  const [vParams] = useSearchParams()
  const [sPeriod, setPeriod] = useSticky('trf.period', vParams.get('period') || '', Boolean(vParams.get('period')))
  const [bVoid, setVoid] = useSticky('trf.void', false)
  const [aType, setType] = useSticky('trf.type', []) // SELF | PARTNER | SETTLE
  const [sSort, setSort] = useSticky('trf.sort', 'date-desc')
  const [sText, setText] = useSticky('trf.text', '')
  const [aWallet, setWallet] = useSticky('trf.wallet', [])
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [bAdding, setAdding] = useState(false)
  const [vInit, setInit] = useState(null) // isi awal form (Settle up)
  const [vBalance, setBalance] = useState(null)
  const bSettleOpened = useRef(false) // ?settle=1 hanya membuka form sekali

  const load = useCallback(() => {
    const sQ = new URLSearchParams({ includeVoid: bVoid })
    if (sPeriod) sQ.set('period', sPeriod)
    apiFetch(`/transfers?${sQ}`)
      .then((d) => {
        setData(d)
        setError('')
      })
      .catch((e) => setError(e.message))
  }, [sPeriod, bVoid])

  useEffect(load, [load])
  useReloadOnLang(load)
  useEffect(() => {
    apiFetch('/splits/balance')
      .then((b) => {
        setBalance(b)
        if (vParams.get('settle') === '1' && b.Direction === 'I_OWE' && !bSettleOpened.current) {
          bSettleOpened.current = true
          setInit({ type: 'SETTLE', amount: b.Amount })
          setAdding(true)
        }
      })
      .catch(() => {})
  }, [vData]) // eslint-disable-line react-hooks/exhaustive-deps
  // dari tombol + (Tambah > Transfer): langsung buka form transfer baru
  useEffect(() => {
    if (vData?.CanAdd && vParams.get('new') === '1' && !bSettleOpened.current) {
      bSettleOpened.current = true
      setInit(null)
      setAdding(true)
    }
  }, [vData]) // eslint-disable-line react-hooks/exhaustive-deps
  useFocusTarget(Boolean(vData))

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>

  const aTyped = vData.Items
  const nSettle = aTyped.filter((v) => v.Type === 'SETTLE' && v.Status !== 'VOID').reduce((n, v) => n + Number(v.Amount), 0)
  const aItems = sortWith(
    aTyped.filter(
      (v) =>
        inSel(aType, v.Type) &&
        (!aWallet.length || aWallet.includes(v.From) || aWallet.includes(v.To)) &&
        textMatch(sText, [v.From, v.To, v.Sender, v.Receiver, v.Note, v.Type, v.Amount]),
    ),
    {
      'date-desc': (x, y) => String(y.Date).localeCompare(String(x.Date)),
      'date-asc': (x, y) => String(x.Date).localeCompare(String(y.Date)),
      'amt-desc': (x, y) => Number(y.Amount) - Number(x.Amount),
    },
    sSort,
  )
  const vTypeLabel = { SELF: t('betweenMyWallets'), PARTNER: `${t('with')} ${vData.PartnerName || ''}`, SETTLE: t('splitBillPayback') }
  const aWalletOpts = countOptions([...aTyped.map((v) => ({ w: v.From })), ...aTyped.map((v) => ({ w: v.To }))], (x) => x.w)
  const bFocus = (vParams.get('focus') || '').startsWith('trf-')
  const sDefaultDate = vData.PeriodInfo && todayWib() > vData.PeriodInfo.End ? vData.PeriodInfo.End : todayWib()

  return (
    <div className="page">
      {(!vData.GoLive || vData.MyWallets.length === 0) && (
        <Notice sType="warn">
          {t('setTheGoLiveDateAnd')}
          <Link to="/settings" className="underline">
            {t('initialSetup')}
          </Link>
          ).
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect aPeriods={vData.Periods} sValue={vData.Period} onChange={setPeriod} />
        <label className="flex items-center gap-1 text-sm text-muted">
          <input type="checkbox" checked={bVoid} onChange={(e) => setVoid(e.target.checked)} /> {t('showVoid')}
        </label>
      </div>

      <SplitBalanceBanner vBalance={vBalance} onSettle={vData.CanAdd ? (n) => (setInit({ type: 'SETTLE', amount: n }), setAdding(true)) : null} onChanged={load} />
      {vData.PartnerName && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <p className="text-xs text-muted">{t('sentTo')} {vData.PartnerName}</p>
            <p className="mt-1 font-bold text-danger">{formatRp(vData.Summary.SentToPartner)}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-muted">{t('receivedFrom')} {vData.PartnerName}</p>
            <p className="mt-1 font-bold text-success">{formatRp(vData.Summary.ReceivedFromPartner)}</p>
          </div>
          <div className="card col-span-2 p-4 sm:col-span-1">
            <p className="text-xs text-muted">{t('netWith')} {vData.PartnerName} {t('receivedSent')}</p>
            <p className="mt-1 font-bold text-heading">{formatRp(vData.Summary.PartnerNet, { bSign: true })}</p>
          </div>
        </div>
      )}
      {vData.PartnerName && nSettle > 0 && <Note className="text-xs text-muted">{t('trfSettleNotCounted', { amount: formatRp(nSettle) })}</Note>}

      <Collapsible
        sTitle={t('transfers')}
        sSub={t('lengthInThisPeriod', { length: aTyped.length })}
        bForceOpen={bAdding || bFocus}
        aside={
          vData.CanAdd &&
          vData.MyWallets.some((w) => w.Type !== 'CREDIT') &&
          !bAdding && (
            <button type="button" onClick={() => (setInit(null), setAdding(true))} className="btn btn-primary btn-sm">
              {t('newTransfer')}
            </button>
          )
        }
      >
        {vData.StartsOn && (
          <p className="mt-2 text-sm text-warning">{t('recordingStartsOn')} {fmtDate(vData.StartsOn)} {t('goLive2')}</p>
        )}
        <Note className="text-xs text-muted">
          {t('payACreditCardTransferFrom')}
        </Note>

        {bAdding && (
          <Sheet sTitle={t('sheetNewTransfer')} onClose={() => setAdding(false)} sWidth="sm:max-w-xl" bStatic>
            <TransferForm
              key={vInit ? `settle-${vInit.amount}` : 'new'}
              vInit={vInit}
              vBalance={vBalance}
              vData={vData}
              sDefaultDate={sDefaultDate}
              onSaved={() => (setAdding(false), load())}
              onCancel={() => setAdding(false)}
            />
          </Sheet>
        )}

        {aTyped.length > 0 && (
          <FilterBar
            sText={sText}
            onText={setText}
            sPlaceholder={t('searchWalletNoteAmount')}
            nShown={aItems.length}
            nTotal={aTyped.length}
            aSelects={[
              { sKey: 'type', sLabel: t('type'), aValue: aType, onChange: setType, aOptions: countOptions(aTyped, (v) => v.Type, (k) => vTypeLabel[k] || k) },
              { sKey: 'wallet', sLabel: t('wallet'), aValue: aWallet, onChange: setWallet, aOptions: aWalletOpts },
            ]}
            vSort={{
              sValue: sSort,
              onChange: setSort,
              aOptions: [
                ['date-desc', t('sortDateDesc')],
                ['date-asc', t('sortDateAsc')],
                ['amt-desc', t('sortAmountDesc')],
              ],
            }}
          />
        )}
        {aItems.length === 0 && (
          <p className="mt-4 text-sm text-muted">
            {aTyped.length > 0 ? t('noTransfersMatchTheFilter') : t('noTransfersV1InThisPeriod', { v1: '' })}
          </p>
        )}
        <PagedList
          aItems={aItems}
          sTag="ul"
          className="mt-2 divide-y divide-line"
          sResetKey={`${vData.Period}-${aType.join()}`}
          bStartAll={bFocus}
          renderItem={(v) => (
            <li key={v.TransferId} id={`trf-${v.TransferId}`} className={`py-3 ${v.Status === 'VOID' ? 'opacity-50' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">
                      {v.From} → {v.To}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vTYPE[v.Type]}`}>{codeLabel(v.Type)}</span>
                    {v.Status === 'VOID' && (
                      <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs text-danger">{t('void2')}</span>
                    )}
                  </div>
                  <p className="text-xs text-muted">
                    {fmtDate(v.Date)} · {v.Sender}
                    {v.Type !== 'SELF' && ` → ${v.Receiver}`}
                    {v.Fee > 0 && t('feeV1', { v1: formatRp(v.Fee) })}
                    {v.Note && ` · ${v.Note}`}
                    {v.Status === 'VOID' && v.VoidReason && t('voidVoidreason', { voidReason: v.VoidReason })}
                  </p>
                </div>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    v.Direction === 'IN' ? 'text-success' : v.Direction === 'OUT' && v.Type !== 'SELF' ? 'text-danger' : 'text-ink'
                  }`}
                >
                  {formatRp(v.Amount)}
                </span>
              </div>
              {v.CanVoid && (
                <div className="mt-1 flex justify-end text-sm">
                  <VoidAction sPath={`/transfers/${v.TransferId}/void`} onDone={load} />
                </div>
              )}
            </li>
          )}
        />
      </Collapsible>
    </div>
  )
}
