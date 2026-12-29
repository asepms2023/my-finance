// =========================
// MYFFAFIN000 - LOGIN
// Perangkat tepercaya + PIN dibuat -> layar PIN (atau sidik jari / Face ID bila aktif di perangkat ini). Selain itu: username & password (+ "Percayai perangkat ini").
// Setelah login dengan percayai perangkat dan PIN belum ada -> ajakan buat PIN (bisa dilewati).
// =========================
import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../shared/AuthContext.jsx'
import { apiFetch } from '../../shared/api.service.js'
import AuthCard, { Notice, PrimaryButton } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import { initials } from '../../shared/initials.js'
import useCountdown from '../../shared/useCountdown.js'
import { lazy, t } from '../../i18n/index.js'
import PinPad from './PinPad.jsx'
import BioUnlock from './BioUnlock.jsx'
import Icon from '../../shared/Icon.jsx'
import { bioAvailable } from '../../shared/passkey.js'
import { useDemoInfo } from '../../shared/demo.js'
import { DemoAccounts } from '../../shared/DemoParts.jsx'

const vREASON = lazy(() => ({
  idle: t('youWereSignedOutAfter30'),
  expired: t('yourSessionHasEndedPleaseSign'),
  reset: t('passwordHasBeenResetPleaseSign'),
}))

export default function LoginPage() {
  const { vUser } = useAuth()
  const [vPin, setPinStatus] = useState(undefined) // undefined = cek dulu
  const [sMode, setMode] = useState('') // '' | 'pin' | 'password'
  const [vOffer, setOffer] = useState(null) // { sPassword } -> ajakan buat PIN
  const [sNote, setNote] = useState('')

  useEffect(() => {
    apiFetch('/auth/pin-status', { bSkipAuthRedirect: true })
      .then((v) => setPinStatus(v))
      .catch(() => setPinStatus({ Available: false }))
  }, [])

  if (vUser && !vOffer) {
    const sTo = vUser.MustChangePassword ? '/change-password' : '/overview' // selalu mulai dari Overview
    return <Navigate to={sTo} replace />
  }
  if (vUser && vOffer) return <OfferPin sPassword={vOffer.sPassword} onDone={() => setOffer(null)} />
  if (vPin === undefined) return <AuthCard sSubtitle={t('signInToMyfinaa')}><p className="text-sm text-muted">{t('pleaseWait')}</p></AuthCard>

  const sNow = sMode || (vPin?.Available ? 'pin' : 'password')
  if (sNow === 'pin')
    return (
      <PinLogin
        vPin={vPin}
        onPassword={(sMsg) => {
          setNote(sMsg || '')
          setMode('password')
        }}
        onOtherAccount={async () => {
          try {
            await apiFetch('/auth/forget-device', { sMethod: 'POST', bSkipAuthRedirect: true })
          } catch {
            /* tetap lanjut ke password */
          }
          setPinStatus({ Available: false })
          setMode('password')
        }}
      />
    )
  return (
    <PasswordLogin
      sNote={sNote}
      onOfferPin={(s) => setOffer(s ? { sPassword: s } : null)}
      onUsePin={vPin?.Available ? () => (setNote(''), setMode('pin')) : null}
    />
  )
}

// =========================
// LOGIN PASSWORD
// =========================
function PasswordLogin({ sNote, onOfferPin, onUsePin }) {
  const { login } = useAuth()
  const [vParams] = useSearchParams()
  const [sIdentity, setIdentity] = useState('')
  const [sPassword, setPassword] = useState('')
  const [bTrust, setTrust] = useState(false)
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [sDemoBusy, setDemoBusy] = useState('')
  const [nLock, setLock] = useCountdown()
  const vDemo = useDemoInfo()
  const bDemo = Boolean(vDemo?.Demo)

  async function demoLogin(vAcc) {
    setError('')
    setDemoBusy(vAcc.Username)
    try {
      await login(vAcc.Username, vAcc.Password, false)
    } catch (vErr) {
      setError(vErr.message)
    } finally {
      setDemoBusy('')
    }
  }

  async function handleSubmit(vEvent) {
    vEvent.preventDefault()
    setError('')
    setBusy(true)
    try {
      const sPw = sPassword
      // ajakan buat PIN harus disiapkan sebelum user di-set, agar tidak langsung pindah ke Overview
      if (bTrust) onOfferPin(sPw)
      const vData = await login(sIdentity, sPw, bTrust)
      if (bTrust && (vData.HasPin || vData.MustChangePassword)) onOfferPin(null)
    } catch (vErr) {
      if (bTrust) onOfferPin(null)
      setPassword('')
      if (vErr.nHttp === 423 && vErr.aData?.RetryAfter) setLock(vErr.aData.RetryAfter)
      setError(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  const sReason = vREASON[vParams.get('reason')]

  return (
    <AuthCard sSubtitle={t('signInToMyfinaa')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {bDemo && <DemoAccounts aAccounts={vDemo.Accounts} sBusy={sDemoBusy} onPick={demoLogin} />}
        {bDemo && <p className="text-center text-xs text-muted">{t('demoOrTypeManually')}</p>}
        {sNote && !sError && <Notice sType="warn">{sNote}</Notice>}
        {sReason && !sError && !sNote && <Notice sType={vParams.get('reason') === 'reset' ? 'ok' : 'warn'}>{sReason}</Notice>}

        <FormField
          sLabel={t('usernameOrEmail')}
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          value={sIdentity}
          onChange={(e) => setIdentity(e.target.value)}
          required
        />
        <FormField
          sLabel={t('password')}
          type="password"
          autoComplete="current-password"
          value={sPassword}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {!onUsePin && !bDemo && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3">
          <input type="checkbox" checked={bTrust} onChange={(e) => setTrust(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--c-accent)]" />
          <span>
            <span className="block text-sm font-semibold text-ink">{t('trustThisDevice')}</span>
            <span className="block text-xs text-muted">{t('trustThisDeviceHint')}</span>
          </span>
        </label>
        )}

        <Notice>{nLock > 0 ? t('tooManyFailedAttemptsTryAgain', { lock: nLock }) : sError}</Notice>

        <PrimaryButton bBusy={bBusy} disabled={nLock > 0}>
          {t('signIn')}
        </PrimaryButton>

        {onUsePin && (
          <button type="button" onClick={onUsePin} className="btn h-11 w-full">
            {t('signInWithPin')}
          </button>
        )}

        {!bDemo && (
          <Link to="/forgot-password" className="block text-center text-sm text-link hover:underline">
            {t('forgotPassword')}
          </Link>
        )}
      </form>
    </AuthCard>
  )
}

// =========================
// LOGIN PIN
// =========================
export function PinLogin({ vPin, onPassword, onOtherAccount, onDone, sHint }) {
  const { loginPin } = useAuth()
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [nReset, setReset] = useState(0)
  // sidik jari dulu bila aktif di perangkat ini & perangkat mendukung; PIN selalu bisa dipilih
  const [sView, setView] = useState(vPin.HasPasskey ? 'check' : 'pin')
  const [bBioOk, setBioOk] = useState(false) // perangkat mendukung (untuk tautan "Gunakan sidik jari")
  useEffect(() => {
    if (sView !== 'check') return
    bioAvailable().then((b) => (setBioOk(b), setView(b ? 'bio' : 'pin')))
  }, [sView])

  async function submit(sPin) {
    setBusy(true)
    setError('')
    try {
      await loginPin(sPin)
      onDone?.()
    } catch (vErr) {
      if (vErr.aData?.NeedPassword) {
        onPassword(vErr.message)
        return
      }
      setError(vErr.message)
      setReset((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard sSubtitle={null}>
      <div className="text-center">
        <span className="avatar mx-auto h-14 w-14 bg-brand-blue text-lg">{initials(vPin.DisplayName)}</span>
        <p className="mt-3 text-lg font-bold text-heading">{t('helloName', { name: vPin.DisplayName })}</p>
        <p className="mt-1 text-sm text-muted">{sHint || (sView === 'pin' ? t('enterPin6') : t('bioTouchToSignIn'))}</p>
      </div>
      {sView === 'check' && <p className="mt-5 text-center text-sm text-muted">{t('pleaseWait')}</p>}
      {sView === 'bio' && (
        <div className="mt-6">
          <BioUnlock onDone={onDone} onPassword={onPassword} onUsePin={(sMsg) => (setError(sMsg || ''), setView('pin'))} />
        </div>
      )}
      {sView === 'pin' && (
        <>
          <div className="mt-5">
            <PinPad onComplete={submit} bBusy={bBusy} nResetKey={nReset} sLeftKey={t('password')} onLeftKey={() => onPassword('')} />
          </div>
          {vPin.HasPasskey && bBioOk && (
            <button type="button" onClick={() => (setError(''), setView('check'))} className="mx-auto mt-3 flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-link hover:underline">
              <Icon sName="fingerprint" className="h-4 w-4" />
              {t('useBiometric')}
            </button>
          )}
        </>
      )}
      <div className="mt-4">
        <Notice>{sError}</Notice>
      </div>
      <div className="mt-4 space-y-2 text-center text-sm">
        <button type="button" onClick={() => onPassword('')} className="cursor-pointer text-link hover:underline">
          {t('signInWithPassword')}
        </button>
        <p className="text-muted">
          {t('notYou')}{' '}
          <button type="button" onClick={onOtherAccount} className="cursor-pointer text-link hover:underline">
            {t('useAnotherAccount')}
          </button>
        </p>
      </div>
    </AuthCard>
  )
}

// =========================
// AJAKAN BUAT PIN (setelah percayai perangkat)
// =========================
function OfferPin({ sPassword, onDone }) {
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
      await apiFetch('/auth/pin', { sMethod: 'POST', vBody: { password: sPassword, pin: sPin } })
      onDone()
    } catch (vErr) {
      setFirst('')
      setError(vErr.message)
      setReset((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard sSubtitle={t('createPinTitle')}>
      <p className="text-center text-sm text-muted">{sFirst ? t('repeatPin') : t('createPinHint')}</p>
      <div className="mt-5">
        <PinPad onComplete={onComplete} bBusy={bBusy} nResetKey={nReset} />
      </div>
      <div className="mt-4">
        <Notice>{sError}</Notice>
      </div>
      <button type="button" onClick={onDone} className="mt-4 block w-full cursor-pointer text-center text-sm text-link hover:underline">
        {t('skipForNow')}
      </button>
    </AuthCard>
  )
}
