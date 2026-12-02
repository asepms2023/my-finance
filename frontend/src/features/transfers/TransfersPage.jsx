// =========================
// MYFFAFIN003 - TRANSFERS
// SELF (antar-dompet sendiri, tarik tunai, bayar kartu kredit) & PARTNER (ke dompet pasangan)
// Transfer tidak diedit: Void lalu buat ulang. Penerima transfer PARTNER juga bisa Void.
// =========================
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FilterBar from '../../shared/FilterBar.jsx'
import { distinctOptions, textMatch } from '../../shared/filterUtils.js'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import useFocusTarget from '../../shared/useFocusTarget.js'
import VoidAction from '../../shared/VoidAction.jsx'
import SplitBalanceBanner from '../splits/SplitBalanceBanner.jsx'
import TransferForm from './TransferForm.jsx'

const vTYPE = {
  SELF: 'bg-slate-100 text-slate-600',
  PARTNER: 'bg-blue-50 text-accent',
  SETTLE: 'bg-amber-50 text-warning',
}

export default function TransfersPage() {
  const [vParams] = useSearchParams()
  const [sPeriod, setPeriod] = useState(vParams.get('period') || '')
  const [bVoid, setVoid] = useState(false)
  const [sType, setType] = useState('') // '' | SELF | PARTNER | SETTLE
  const [sText, setText] = useState('')
  const [sWallet, setWallet] = useState('')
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
  useFocusTarget(Boolean(vData))

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading…</p>

  const aTyped = sType ? vData.Items.filter((v) => v.Type === sType) : vData.Items
  const aItems = aTyped.filter(
    (v) =>
      (!sWallet || v.From === sWallet || v.To === sWallet) &&
      textMatch(sText, [v.From, v.To, v.Sender, v.Receiver, v.Note, v.Type, v.Amount]),
  )
  const aWalletOpts = distinctOptions([...aTyped.map((v) => ({ w: v.From })), ...aTyped.map((v) => ({ w: v.To }))], (x) => x.w)
  const bFocus = (vParams.get('focus') || '').startsWith('trf-')
  const sDefaultDate = vData.PeriodInfo && todayWib() > vData.PeriodInfo.End ? vData.PeriodInfo.End : todayWib()

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {(!vData.GoLive || vData.MyWallets.length === 0) && (
        <Notice sType="warn">
          Set the go-live date and add wallets first (
          <Link to="/settings" className="underline">
            Initial Setup
          </Link>
          ).
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect aPeriods={vData.Periods} sValue={vData.Period} onChange={setPeriod} />
        <select value={sType} onChange={(e) => setType(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" aria-label="Transfer type">
          <option value="">All types</option>
          <option value="SELF">Between my wallets</option>
          {vData.PartnerName && <option value="PARTNER">With {vData.PartnerName}</option>}
          {vData.PartnerName && <option value="SETTLE">Split bill payback</option>}
        </select>
        <label className="flex items-center gap-1 text-sm text-slate-600">
          <input type="checkbox" checked={bVoid} onChange={(e) => setVoid(e.target.checked)} /> Show void
        </label>
      </div>

      <SplitBalanceBanner vBalance={vBalance} onSettle={vData.CanAdd ? (n) => (setInit({ type: 'SETTLE', amount: n }), setAdding(true)) : null} onChanged={load} />
      {vData.PartnerName && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Sent to {vData.PartnerName}</p>
            <p className="mt-1 font-bold text-danger">{formatRp(vData.Summary.SentToPartner)}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Received from {vData.PartnerName}</p>
            <p className="mt-1 font-bold text-success">{formatRp(vData.Summary.ReceivedFromPartner)}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Net with {vData.PartnerName} (received − sent)</p>
            <p className="mt-1 font-bold text-primary">{formatRp(vData.Summary.PartnerNet, { bSign: true })}</p>
          </div>
        </div>
      )}

      <Collapsible
        sTitle="Transfers"
        sSub={`${aTyped.length} in this period`}
        bForceOpen={bAdding || bFocus}
        aside={
          vData.CanAdd &&
          vData.MyWallets.some((w) => w.Type !== 'CREDIT') &&
          !bAdding && (
            <button type="button" onClick={() => (setInit(null), setAdding(true))} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white">
              + New transfer
            </button>
          )
        }
      >
        {vData.StartsOn && (
          <p className="mt-2 text-sm text-warning">Recording starts on {fmtDate(vData.StartsOn)} (go-live).</p>
        )}
        <p className="text-xs text-slate-500">
          Pay a credit card = transfer from your bank to the card. Transfers cannot be edited: void and create again.
        </p>

        {bAdding && (
          <div className="mt-3">
            <TransferForm
              key={vInit ? `settle-${vInit.amount}` : 'new'}
              vInit={vInit}
              vBalance={vBalance}
              vData={vData}
              sDefaultDate={sDefaultDate}
              onSaved={() => (setAdding(false), load())}
              onCancel={() => setAdding(false)}
            />
          </div>
        )}

        {aTyped.length > 0 && (
          <FilterBar
            sText={sText}
            onText={setText}
            sPlaceholder="Search wallet, note, amount…"
            nShown={aItems.length}
            nTotal={aTyped.length}
            aSelects={[{ sKey: 'wallet', sLabel: 'Wallet', sValue: sWallet, onChange: setWallet, aOptions: aWalletOpts }]}
          />
        )}
        {aItems.length === 0 && (
          <p className="mt-4 text-sm text-slate-500">
            {aTyped.length > 0 ? 'No transfers match the filter.' : `No transfers ${sType ? 'of this type ' : ''}in this period.`}
          </p>
        )}
        <PagedList
          aItems={aItems}
          sTag="ul"
          className="mt-2 divide-y divide-slate-100"
          sResetKey={`${vData.Period}-${sType}`}
          bStartAll={bFocus}
          renderItem={(v) => (
            <li key={v.TransferId} id={`trf-${v.TransferId}`} className={`py-3 ${v.Status === 'VOID' ? 'opacity-50' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-800">
                      {v.From} → {v.To}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vTYPE[v.Type]}`}>{v.Type}</span>
                    {v.Status === 'VOID' && (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-danger">VOID</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {fmtDate(v.Date)} · {v.Sender}
                    {v.Type !== 'SELF' && ` → ${v.Receiver}`}
                    {v.Fee > 0 && ` · fee ${formatRp(v.Fee)}`}
                    {v.Note && ` · ${v.Note}`}
                    {v.Status === 'VOID' && v.VoidReason && ` · void: ${v.VoidReason}`}
                  </p>
                </div>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    v.Direction === 'IN' ? 'text-success' : v.Direction === 'OUT' && v.Type !== 'SELF' ? 'text-danger' : 'text-slate-800'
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
