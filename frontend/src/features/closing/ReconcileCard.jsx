// Langkah 2: cocokkan saldo. Isi saldo ASLI sekarang (lihat di aplikasi bank / e-wallet / dompet), aplikasi
// langsung menunjukkan selisihnya. Dompet pasangan hanya bisa dilihat statusnya.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { formatRp } from '../../shared/money.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'

function DiffBadge({ r }) {
  if (r.Status === 'NOT_CHECKED') return <span className="text-xs text-faint">{t('notChecked')}</span>
  if (r.Status === 'MATCH') return <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{t('matches')}</span>
  return (
    <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
      {t('realIs')} {formatRp(Math.abs(r.Diff))} {r.Diff > 0 ? t('moreLower') : t('lessLower')}
    </span>
  )
}

export default function ReconcileCard({ sCode, vRec, onSaved }) {
  const toast = useToast()
  const [vInput, setInput] = useState({})
  const [bBusy, setBusy] = useState(false)
  const aMine = vRec.Rows.filter((r) => r.Mine)
  const aOther = vRec.Rows.filter((r) => !r.Mine)
  const bDirty = Object.values(vInput).some((s) => s !== '' && s !== undefined)

  async function save() {
    setBusy(true)
    try {
      const rows = Object.entries(vInput)
        .filter(([, s]) => s !== '' && s !== undefined)
        .map(([k, s]) => ({ walletId: Number(k), real: s }))
      await apiFetch(`/closing/${sCode}/reconcile`, { sMethod: 'PUT', vBody: { rows } })
      toast.success(t('balancesSaved'))
      setInput({})
      onSaved()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {t('openYourBankEWalletApp')} <b>{t('rightNow')}</b>{t('ifItDoesnTMatchA')} <Link to="/transactions" className="text-link">{t('recordIt')}</Link> {t('andTheDifferenceUpdatesByItself')}
      </p>
      <div className="divide-y divide-line rounded-xl border border-line">
        {aMine.map((r) => (
          <div key={r.WalletId} className="grid grid-cols-1 items-center gap-2 p-3 sm:grid-cols-[1fr_10rem_12rem]">
            <div>
              <p className="font-semibold text-ink">
                {r.Wallet} <span className="text-xs font-normal text-faint">{r.Type.toLowerCase()}</span>
              </p>
              <p className="text-xs text-muted">
                {t('inApp')} {formatRp(r.App)}
                {r.Real != null && t('youEnteredV1', { v1: formatRp(r.Real) })}
              </p>
            </div>
            <DiffBadge r={r} />
            <MoneyInput
              aria-label={t('realBalanceOfWallet', { wallet: r.Wallet })}
              sValue={vInput[r.WalletId] ?? ''}
              onChange={(s) => setInput((v) => ({ ...v, [r.WalletId]: s }))}
              bAllowNegative={r.Type === 'CREDIT'}
              placeholder={r.Type === 'CREDIT' ? t('billAsMinus') : t('realBalance')}
            />
          </div>
        ))}
      </div>
      {aMine.length > 0 && (
        <button
          type="button"
          onClick={save}
          disabled={!bDirty || bBusy}
          className="btn btn-primary"
        >
          {bBusy ? t('saving') : t('saveCompare')}
        </button>
      )}
      {aOther.length > 0 && (
        <div className="rounded-xl bg-sunken p-3 text-sm">
          <p className="mb-1 text-xs font-semibold text-muted">{aOther[0].Owner}{t('sWalletsCheckedBy')} {aOther[0].Owner})</p>
          {aOther.map((r) => (
            <p key={r.WalletId} className="flex items-center gap-2 py-0.5">
              <span className="flex-1 text-muted">{r.Wallet}</span>
              <DiffBadge r={r} />
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
