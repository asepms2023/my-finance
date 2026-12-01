// =========================
// FORGOT PASSWORD (BRD 5.1): email -> OTP 4 digit (2 menit) -> password baru
// =========================
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import AuthCard, { Notice, PrimaryButton } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import PasswordChecklist from '../../shared/PasswordChecklist.jsx'
import { isPasswordValid } from '../../shared/passwordPolicy.js'
import useCountdown, { formatMmSs } from '../../shared/useCountdown.js'

export default function ForgotPasswordPage() {
  const vNavigate = useNavigate()
  const [nStep, setStep] = useState(1)
  const [sEmail, setEmail] = useState('')
  const [sOtp, setOtp] = useState('')
  const [sResetToken, setResetToken] = useState('')
  const [sNew, setNew] = useState('')
  const [sConfirm, setConfirm] = useState('')
  const [sError, setError] = useState('')
  const [sInfo, setInfo] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [nValid, setValid] = useCountdown()
  const [nResend, setResend] = useCountdown()

  async function run(fnAction) {
    setError('')
    setBusy(true)
    try {
      await fnAction()
    } catch (vErr) {
      if (vErr.nHttp === 429 && vErr.aData?.RetryAfter) setResend(vErr.aData.RetryAfter)
      setError(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  const sendCode = () =>
    run(async () => {
      const vData = await apiFetch('/auth/forgot', { sMethod: 'POST', vBody: { email: sEmail } })
      setValid(vData.ValidSeconds)
      setResend(vData.ResendSeconds)
      setOtp('')
      setInfo(`If ${sEmail} is registered, a 4-digit code has been sent. Check Inbox and Spam.`)
      setStep(2)
    })

  const verifyCode = () =>
    run(async () => {
      const vData = await apiFetch('/auth/verify-otp', { sMethod: 'POST', vBody: { email: sEmail, otp: sOtp } })
      setResetToken(vData.ResetToken)
      setInfo('')
      setStep(3)
    })

  const savePassword = () =>
    run(async () => {
      await apiFetch('/auth/reset-password', {
        sMethod: 'POST',
        vBody: { email: sEmail, resetToken: sResetToken, newPassword: sNew },
      })
      vNavigate('/login?reason=reset', { replace: true })
    })

  return (
    <AuthCard sSubtitle="Reset your password">
      {nStep === 1 && (
        <form onSubmit={(e) => (e.preventDefault(), sendCode())} className="space-y-4">
          <FormField
            sLabel="Registered email (primary or secondary)"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            value={sEmail}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Notice>{sError}</Notice>
          <PrimaryButton bBusy={bBusy} disabled={nResend > 0}>
            {nResend > 0 ? `Send code (${nResend}s)` : 'Send code'}
          </PrimaryButton>
        </form>
      )}

      {nStep === 2 && (
        <form onSubmit={(e) => (e.preventDefault(), verifyCode())} className="space-y-4">
          <Notice sType="ok">{sInfo}</Notice>
          <FormField
            sLabel="4-digit code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            value={sOtp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            sHint={nValid > 0 ? `Code expires in ${formatMmSs(nValid)}` : 'Code has expired. Send a new code.'}
            required
          />
          <Notice>{sError}</Notice>
          <PrimaryButton bBusy={bBusy} disabled={sOtp.length !== 4 || nValid <= 0}>
            Verify
          </PrimaryButton>
          <button
            type="button"
            onClick={sendCode}
            disabled={nResend > 0 || bBusy}
            className="w-full text-center text-sm text-accent hover:underline disabled:text-slate-400 disabled:no-underline"
          >
            {nResend > 0 ? `Resend code in ${nResend}s` : 'Resend code'}
          </button>
        </form>
      )}

      {nStep === 3 && (
        <form onSubmit={(e) => (e.preventDefault(), savePassword())} className="space-y-4">
          <div>
            <FormField
              sLabel="New password"
              type="password"
              autoComplete="new-password"
              value={sNew}
              onChange={(e) => setNew(e.target.value)}
              required
            />
            <PasswordChecklist sPassword={sNew} />
          </div>
          <FormField
            sLabel="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={sConfirm}
            onChange={(e) => setConfirm(e.target.value)}
            sHint={sConfirm && sConfirm !== sNew ? 'Passwords do not match' : ''}
            required
          />
          <Notice>{sError}</Notice>
          <PrimaryButton bBusy={bBusy} disabled={!isPasswordValid(sNew) || sNew !== sConfirm}>
            Save new password
          </PrimaryButton>
          <p className="text-center text-xs text-slate-500">You have 5 minutes to set the new password.</p>
        </form>
      )}

      <Link to="/login" className="mt-4 block text-center text-sm text-slate-500 hover:underline">
        Back to sign in
      </Link>
    </AuthCard>
  )
}
