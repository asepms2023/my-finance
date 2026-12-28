// =========================
// KEAMANAN - lembar Buat/Ubah PIN, konfirmasi dengan password, konfirmasi biasa
// Dipecah dari SecurityCard.jsx (< 350 baris per file)
// =========================
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import Sheet from '../../shared/Sheet.jsx'
import { t } from '../../i18n/index.js'
import PinPad from '../auth/PinPad.jsx'

// ===== Sheet: buat/ubah PIN (password lalu PIN dua kali) =====
export function PinSheet({ bChange, onClose, onDone }) {
  const [sPw, setPw] = useState('')
  const [bPwOk, setPwOk] = useState(false)
  const [sFirst, setFirst] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [nReset, setReset] = useState(0)

  async function onComplete(sPin) {
    if (!sFirst) {
      setFirst(sPin)
      setError('')
      setReset((n) => n + 1)
      return
    }
    if (sPin !== sFirst) {
      setFirst('')
      setError(t('pinNotMatch'))
      setReset((n) => n + 1)
      return
    }
    setBusy(true)
    try {
      await apiFetch('/auth/pin', { sMethod: 'POST', vBody: { password: sPw, pin: sPin } })
      onDone()
    } catch (e) {
      setFirst('')
      setError(e.message)
      setReset((n) => n + 1)
      if (/password/i.test(e.message)) setPwOk(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet sTitle={bChange ? t('changePin') : t('createPin')} onClose={onClose} sWidth="sm:max-w-sm">
      {!bPwOk ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (sPw) setPwOk(true)
          }}
          className="space-y-3"
        >
          <FormField sLabel={t('confirmWithYourPassword')} type="password" autoComplete="current-password" value={sPw} onChange={(e) => setPw(e.target.value)} required />
          <Notice>{sError}</Notice>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={!sPw}>{t('next')}</button>
            <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          </div>
        </form>
      ) : (
        <div>
          <p className="mb-4 text-center text-sm text-muted">{sFirst ? t('repeatPin') : t('createPinHint')}</p>
          <PinPad onComplete={onComplete} bBusy={bBusy} nResetKey={nReset} />
          <div className="mt-3">
            <Notice>{sError}</Notice>
          </div>
        </div>
      )}
    </Sheet>
  )
}

export function PasswordSheet({ sTitle, sNote, sAction, bDanger, fnSubmit, onClose, onDone }) {
  const [sPw, setPw] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  return (
    <Sheet sTitle={sTitle} onClose={onClose} sWidth="sm:max-w-sm">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            await fnSubmit(sPw)
            onDone()
          } catch (vErr) {
            setError(vErr.message)
            setBusy(false)
          }
        }}
        className="space-y-3"
      >
        {sNote && <p className="text-sm text-muted">{sNote}</p>}
        <FormField sLabel={t('confirmWithYourPassword')} type="password" autoComplete="current-password" value={sPw} onChange={(e) => setPw(e.target.value)} required />
        <Notice>{sError}</Notice>
        {/* form biasa: [Aksi] [Batal] rata kiri; tindakan berisiko (merah): [Batal] [Aksi] rata kanan */}
        <div className={`flex flex-wrap gap-2 ${bDanger ? 'flex-row-reverse justify-start' : ''}`}>
          <button type="submit" className={`btn ${bDanger ? 'btn-danger' : 'btn-primary'}`} disabled={bBusy || !sPw}>
            {bBusy ? t('pleaseWait') : sAction}
          </button>
          <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
        </div>
      </form>
    </Sheet>
  )
}

export function ConfirmSheet({ sTitle, sNote, fnSubmit, onClose, onDone }) {
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  return (
    <Sheet sTitle={sTitle} onClose={onClose} sWidth="sm:max-w-sm">
      <p className="text-sm text-muted">{sNote}</p>
      <div className="mt-3">
        <Notice>{sError}</Notice>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={bBusy}
          onClick={async () => {
            setBusy(true)
            try {
              await fnSubmit()
              onDone()
            } catch (e) {
              setError(e.message)
              setBusy(false)
            }
          }}
        >
          {bBusy ? t('pleaseWait') : t('revoke')}
        </button>
      </div>
    </Sheet>
  )
}
