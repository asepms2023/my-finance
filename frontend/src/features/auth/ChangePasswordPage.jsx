// =========================
// GANTI PASSWORD (wajib setelah password sementara dari pasangan)
// =========================
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { useAuth } from '../../shared/AuthContext.jsx'
import AuthCard, { Notice, PrimaryButton } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import PasswordChecklist from '../../shared/PasswordChecklist.jsx'
import { isPasswordValid } from '../../shared/passwordPolicy.js'

export default function ChangePasswordPage() {
  const vNavigate = useNavigate()
  const { vUser, refreshUser, logout } = useAuth()
  const [sCurrent, setCurrent] = useState('')
  const [sNew, setNew] = useState('')
  const [sConfirm, setConfirm] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)

  async function handleSubmit(vEvent) {
    vEvent.preventDefault()
    setError('')
    setBusy(true)
    try {
      await apiFetch('/auth/change-password', {
        sMethod: 'POST',
        vBody: { currentPassword: sCurrent, newPassword: sNew },
      })
      await refreshUser()
      vNavigate('/overview', { replace: true })
    } catch (vErr) {
      setError(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  const bForced = vUser?.MustChangePassword

  return (
    <AuthCard sSubtitle={bForced ? 'Set your own password to continue' : 'Change password'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {bForced && (
          <Notice sType="warn">Your partner reset your password. Please replace the temporary password now.</Notice>
        )}
        <FormField
          sLabel={bForced ? 'Temporary password' : 'Current password'}
          type="password"
          autoComplete="current-password"
          value={sCurrent}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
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
          Save password
        </PrimaryButton>
        <p className="text-center text-xs text-slate-500">Other devices will be signed out.</p>
        <button
          type="button"
          onClick={() => (bForced ? logout() : vNavigate(-1))}
          className="w-full text-center text-sm text-slate-500 hover:underline"
        >
          {bForced ? 'Sign out' : 'Cancel'}
        </button>
      </form>
    </AuthCard>
  )
}
