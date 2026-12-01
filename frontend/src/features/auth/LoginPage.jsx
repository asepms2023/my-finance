// =========================
// MYFFAFIN000 - LOGIN
// =========================
import { useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../shared/AuthContext.jsx'
import AuthCard, { Notice, PrimaryButton } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import useCountdown from '../../shared/useCountdown.js'

const vREASON = {
  idle: 'You were signed out after 30 minutes of inactivity.',
  expired: 'Your session has ended. Please sign in again.',
  reset: 'Password has been reset. Please sign in with your new password.',
}

export default function LoginPage() {
  const { vUser, login } = useAuth()
  const vLocation = useLocation()
  const [vParams] = useSearchParams()
  const [sIdentity, setIdentity] = useState('')
  const [sPassword, setPassword] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [nLock, setLock] = useCountdown()

  if (vUser) {
    const sTo = vUser.MustChangePassword ? '/change-password' : vLocation.state?.sFrom || '/overview'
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
    <AuthCard sSubtitle="Sign in to continue">
      <form onSubmit={handleSubmit} className="space-y-4">
        {sReason && !sError && <Notice sType={vParams.get('reason') === 'reset' ? 'ok' : 'warn'}>{sReason}</Notice>}

        <FormField
          sLabel="Username or Email"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          value={sIdentity}
          onChange={(e) => setIdentity(e.target.value)}
          required
        />
        <FormField
          sLabel="Password"
          type="password"
          autoComplete="current-password"
          value={sPassword}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <Notice>{nLock > 0 ? `Too many failed attempts. Try again in ${nLock} seconds.` : sError}</Notice>

        <PrimaryButton bBusy={bBusy} disabled={nLock > 0}>
          Sign In
        </PrimaryButton>

        <Link to="/forgot-password" className="block text-center text-sm text-accent hover:underline">
          Forgot password?
        </Link>
      </form>
    </AuthCard>
  )
}
