// =========================
// TOMBOL ⊕ (HP): pilih jenis catatan, lalu form transaksi langsung di pop-up
// Setelah tersimpan: kirim event 'myf:data-changed' agar halaman yang terbuka memuat ulang datanya
// =========================
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import TransactionForm from '../features/transactions/TransactionForm.jsx'
import { apiFetch } from './api.service.js'
import { notifyDataChanged } from './events.js'
import Icon from './Icon.jsx'
import Sheet from './Sheet.jsx'
import { lazy, t } from '../i18n/index.js'

const aCHOICES = lazy(() => ([
  ['EXPENSE', t('expense'), t('spendingFromAWallet'), 'arrow-up', 'text-danger'],
  ['INCOME', t('income2'), t('moneyComingIn'), 'arrow-down', 'text-success'],
  ['TRANSFER', t('transfer'), t('betweenWalletsOrToYourPartner'), 'transfer', 'text-link'],
]))

export default function QuickAdd({ onClose }) {
  const vNavigate = useNavigate()
  const [sType, setType] = useState('')
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')

  useEffect(() => {
    apiFetch('/transactions/options')
      .then(setOptions)
      .catch((e) => setError(e.message))
  }, [])

  function pick(k) {
    if (k === 'TRANSFER') {
      onClose()
      vNavigate('/transfers?new=1')
      return
    }
    setType(k)
  }

  if (!sType)
    return (
      <Sheet sTitle={t('add')} onClose={onClose}>
        <div className="grid gap-2">
          {aCHOICES.map(([k, sLabel, sDesc, sIcon, sTone]) => (
            <button key={k} type="button" onClick={() => pick(k)} className="flex items-center gap-3 rounded-xl border border-line p-3 text-left hover:bg-sunken">
              <span className={`grid h-10 w-10 place-items-center rounded-xl bg-sunken ${sTone}`}>
                <Icon sName={sIcon} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{sLabel}</span>
                <span className="block text-xs text-muted">{sDesc}</span>
              </span>
              <Icon sName="chevron-right" className="h-4 w-4 text-faint" />
            </button>
          ))}
        </div>
      </Sheet>
    )

  return (
    <Sheet sTitle={sType === 'INCOME' ? t('addIncome') : t('addExpense')} onClose={onClose}>
      {sError && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{sError}</p>}
      {!vOptions && !sError && <p className="text-sm text-muted">{t('loading')}</p>}
      {vOptions && (
        <TransactionForm
          vOptions={vOptions}
          sDefaultType={sType}
          onSaved={() => (notifyDataChanged(), onClose())}
          onSavedAnother={notifyDataChanged}
          onCancel={onClose}
        />
      )}
    </Sheet>
  )
}
