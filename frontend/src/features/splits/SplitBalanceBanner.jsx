// Saldo antar pasangan dari split bill (Formula I.4)
// - Yang berhutang: tombol Settle up
// - Yang menalangi: "Write off" = relakan sebagian/seluruh sisa (menjadi expense sendiri, expense pasangan berkurang)
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import Sheet from '../../shared/Sheet.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'

function WriteOff({ vBalance, onDone }) {
  const toast = useToast()
  const [bOpen, setOpen] = useState(false)
  const [sAmount, setAmount] = useState(String(vBalance.Amount))
  const [bBusy, setBusy] = useState(false)
  const nAmount = Number(sAmount || 0)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/splits/write-off', { sMethod: 'POST', vBody: { amount: sAmount || '0' } })
      toast.success(t('v1WrittenOff', { v1: formatRp(nAmount) }))
      setOpen(false)
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-outline btn-sm">
        {t('writeOff')}
      </button>
      {bOpen && (
    <Sheet sTitle={t('writeOff')} onClose={() => setOpen(false)}>
    <form onSubmit={submit} noValidate className="space-y-3 text-body">
      <p className="text-xs">
        {t('treatPartOfWhat')} {vBalance.PartnerName} {t('owesAsSettledThatAmountMoves')} {vBalance.PartnerName}{t('sExpenseToYoursAndNo')}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-44">
          <MoneyInput sValue={sAmount} onChange={setAmount} aria-label={t('amountToWriteOff')} />
        </div>
        <button type="submit" disabled={bBusy || nAmount <= 0 || nAmount > vBalance.Amount} className="btn btn-primary btn-sm">
          {bBusy ? t('saving') : t('writeOffV1', { v1: formatRp(nAmount) })}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-sm">
          {t('cancel')}
        </button>
      </div>
      {nAmount > vBalance.Amount && <p className="text-xs text-danger">{t('max')} {formatRp(vBalance.Amount)}</p>}
    </form>
    </Sheet>
      )}
    </>
  )
}

export default function SplitBalanceBanner({ vBalance, onSettle, onChanged }) {
  if (!vBalance || vBalance.Direction === 'SETTLED') return null
  const bIOwe = vBalance.Direction === 'I_OWE'
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm ${bIOwe ? 'bg-warning-soft text-warning' : 'bg-info-soft text-link'}`}>
      <span className="flex-1">
        <b>{vBalance.Text}</b> <span className="text-xs text-muted">{t('fromSplitBills')}</span>
      </span>
      {bIOwe &&
        (onSettle ? (
          <button type="button" onClick={() => onSettle(vBalance.Amount)} className="btn btn-warning btn-sm">
            {t('settleUp2')} {formatRp(vBalance.Amount)}
          </button>
        ) : (
          <Link to="/transfers?settle=1" className="btn btn-warning btn-sm">
            {t('settleUp2')}
          </Link>
        ))}
      {!bIOwe && onChanged && <WriteOff key={vBalance.Amount} vBalance={vBalance} onDone={onChanged} />}
    </div>
  )
}
