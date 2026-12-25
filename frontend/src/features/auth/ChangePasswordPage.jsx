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
import { t } from '../../i18n/index.js'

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
    <AuthCard sSubtitle={bForced ? t('setYourOwnPasswordToContinue') : t('changePassword')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {bForced && (
          <Notice sType="warn">{t('yourPartnerResetYourPasswordPlease')}</Notice>
        )}
        <FormField
          sLabel={bForced ? t('temporaryPassword') : t('currentPassword')}
          type="password"
          autoComplete="current-password"
          value={sCurrent}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
        <div>
          <FormField
            sLabel={t('newPassword')}
            type="password"
            autoComplete="new-password"
            value={sNew}
            onChange={(e) => setNew(e.target.value)}
            required
          />
          <PasswordChecklist sPassword={sNew} />
        </div>
        <FormField
          sLabel={t('confirmNewPassword')}
          type="password"
          autoComplete="new-password"
          value={sConfirm}
          onChange={(e) => setConfirm(e.target.value)}
          sHint={sConfirm && sConfirm !== sNew ? t('passwordsDoNotMatch') : ''}
          required
        />
        <Notice>{sError}</Notice>
        <PrimaryButton bBusy={bBusy} disabled={!isPasswordValid(sNew) || sNew !== sConfirm}>
          {t('savePassword')}
        </PrimaryButton>
        <p className="text-center text-xs text-muted">{t('otherDevicesWillBeSignedOut')}</p>
        <button
          type="button"
          onClick={() => (bForced ? logout() : vNavigate(-1))}
          className="w-full text-center text-sm text-muted hover:underline"
        >
          {bForced ? t('signOut') : t('cancel')}
        </button>
      </form>
    </AuthCard>
  )
}
