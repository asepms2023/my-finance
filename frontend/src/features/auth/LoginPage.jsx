// =========================
// MYFFAFIN000 - LOGIN
// =========================
import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../shared/AuthContext.jsx'
import AuthCard, { Notice, PrimaryButton } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import useCountdown from '../../shared/useCountdown.js'
import { lazy, t } from '../../i18n/index.js'

const vREASON = lazy(() => ({
  idle: t('youWereSignedOutAfter30'),
  expired: t('yourSessionHasEndedPleaseSign'),
  reset: t('passwordHasBeenResetPleaseSign'),
}))

export default function LoginPage() {
  const { vUser, login } = useAuth()
  const [vParams] = useSearchParams()
  const [sIdentity, setIdentity] = useState('')
  const [sPassword, setPassword] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [nLock, setLock] = useCountdown()

  if (vUser) {
    const sTo = vUser.MustChangePassword ? '/change-password' : '/overview' // selalu mulai dari Overview
    return <Navigate to={sTo} replace />
  }

  async function handleSubmit(vEvent) {
    vEvent.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(sIdentity, sPassword)
      // Navigasi terjadi otomatis lewat <Navigate> di atas
    } catch (vErr) {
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
        {sReason && !sError && <Notice sType={vParams.get('reason') === 'reset' ? 'ok' : 'warn'}>{sReason}</Notice>}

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

        <Notice>{nLock > 0 ? t('tooManyFailedAttemptsTryAgain', { lock: nLock }) : sError}</Notice>

        <PrimaryButton bBusy={bBusy} disabled={nLock > 0}>
          {t('signIn')}
        </PrimaryButton>

        <Link to="/forgot-password" className="block text-center text-sm text-link hover:underline">
          {t('forgotPassword')}
        </Link>
      </form>
    </AuthCard>
  )
}
