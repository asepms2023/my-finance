// =========================
// MYFFAFIN010 - SETTINGS (bagian Akun; pengaturan lain menyusul)
// =========================
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { useAuth } from '../../shared/AuthContext.jsx'
import { Notice } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { HubBody, HubToolbar, Section, useSettingsHub } from './SettingsHub.jsx'
import ActivityLog from './ActivityLog.jsx'
import AppSettings from './AppSettings.jsx'
import AppearanceCard from './AppearanceCard.jsx'
import SecurityCard from './SecurityCard.jsx'
import { useDemo } from '../../shared/demo.js'
import { DemoLocked } from '../../shared/DemoParts.jsx'
import { t } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'


function ProfileEditor({ vUser, onSaved, onClose }) {
  const toast = useToast()
  const [sDisplay, setDisplay] = useState(vUser.DisplayName)
  const [sUsername, setUsername] = useState(vUser.Username)
  const [sPassword, setPassword] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const bUsernameChanged = sUsername.trim().toLowerCase() !== vUser.Username

  async function save(vEvent) {
    vEvent.preventDefault()
    setError('')
    setBusy(true)
    try {
      const vData = await apiFetch('/auth/profile', {
        sMethod: 'PUT',
        vBody: {
          displayName: sDisplay,
          username: sUsername,
          currentPassword: bUsernameChanged ? sPassword : null,
        },
      })
      toast.success(t('profileUpdated'))
      onSaved(vData)
    } catch (vErr) {
      setError(vErr.message)
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <FormField sLabel={t('displayName')} value={sDisplay} maxLength={50} onChange={(e) => setDisplay(e.target.value)} required />
      <FormField
        sLabel={t('username')}
        value={sUsername}
        maxLength={30}
        autoCapitalize="none"
        onChange={(e) => setUsername(e.target.value.toLowerCase())}
        sHint={t('n330CharactersLowercaseLettersNumbers')}
        required
      />
      {bUsernameChanged && (
        <FormField
          sLabel={t('currentPasswordRequiredToChangeUsername')}
          type="password"
          autoComplete="current-password"
          value={sPassword}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      )}
      <Notice>{sError}</Notice>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="btn btn-primary"
        >
          {bBusy ? t('pleaseWait') : t('save')}
        </button>
        <button type="button" onClick={onClose} className="btn">
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

export default function SettingsPage() {
  const { vUser, setUser, logout } = useAuth()
  const toast = useToast()
  const [aUsers, setUsers] = useState([])
  const [sMyPassword, setMyPassword] = useState('')
  const [sTemp, setTemp] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [bConfirm, setConfirm] = useState(false)
  const [bEdit, setEdit] = useState(false)
  const bDemo = useDemo()

  useEffect(() => {
    apiFetch('/users').then(setUsers).catch((vErr) => setError(vErr.message))
  }, [])

  const vPartner = aUsers.find((v) => !v.IsMe)
  const vHub = useSettingsHub()

  async function resetPartner(vEvent) {
    vEvent.preventDefault()
    setError('')
    setBusy(true)
    try {
      const vData = await apiFetch(`/users/${vPartner.UserId}/reset-password`, {
        sMethod: 'POST',
        vBody: { myPassword: sMyPassword },
      })
      setTemp(vData.TemporaryPassword)
      setMyPassword('')
      setConfirm(false)
      toast.success(t('temporaryPasswordCreated'))
    } catch (vErr) {
      setError(vErr.message)
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  async function logoutAll() {
    try {
      await apiFetch('/auth/logout-all', { sMethod: 'POST' })
    } catch {
      /* abaikan */
    }
    logout()
  }

  return (
    <div className="page page-narrow space-y-4">
      <HubToolbar vHub={vHub} />
      <HubBody vHub={vHub}>
      <Section sKey="account" sIcon="user" nOrder={10} sTitle={t('myAccount')} sDesc={t('setDescAccount')}>
        {bEdit ? (
          <ProfileEditor
            vUser={vUser}
            onClose={() => setEdit(false)}
            onSaved={(vData) => {
              setUser(vData)
              setEdit(false)
            }}
          />
        ) : (
          <>
            <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
              <dt className="text-muted">{t('name')}</dt>
              <dd>{vUser?.DisplayName}</dd>
              <dt className="text-muted">{t('username')}</dt>
              <dd>{vUser?.Username}</dd>
              <dt className="text-muted">{t('primaryEmail')}</dt>
              <dd className="break-all">{vUser?.EmailPrimary}</dd>
              <dt className="text-muted">{t('secondaryEmail')}</dt>
              <dd className="break-all">{vUser?.EmailSecondary || '-'}</dd>
            </dl>
            {bDemo && <div className="mt-4"><DemoLocked sText={t('demoLockedAccount')} /></div>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEdit(true)}
                disabled={bDemo}
                className="btn btn-primary"
              >
                {t('editProfile')}
              </button>
              {bDemo ? (
                <button type="button" disabled className="btn">{t('changePassword')}</button>
              ) : (
                <Link
                  to="/change-password"
                  className="btn"
                >
                  {t('changePassword')}
                </Link>
              )}
              <button
                type="button"
                onClick={logoutAll}
                disabled={bDemo}
                className="btn"
              >
                {t('signOutAllDevices')}
              </button>
            </div>
          </>
        )}
      </Section>

      <Section sKey="security" sIcon="shield" nOrder={20} sTitle={t('pinAndDevices')} sDesc={t('setDescSecurity')}>
        {bDemo ? <DemoLocked sText={t('demoLockedAccount')} /> : <SecurityCard />}
      </Section>

      <Section sKey="appearance" sIcon="palette" nOrder={30} sTitle={t('appearance')} sDesc={t('setDescAppearance')}>
        <AppearanceCard />
      </Section>

      <Section sKey="partner" sIcon="key" nOrder={110} sTitle={t('resetPartnerPassword')} sDesc={t('setDescPartner')}>
        {bDemo && <DemoLocked sText={t('demoLockedAccount')} />}
        {!vPartner && !sError && <p className="text-sm text-muted">{t('noPartnerAccountYet')}</p>}
        {vPartner && !sTemp && (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              {t('useThisIf')} <b>{vPartner.DisplayName}</b> {t('forgotTheirPasswordAndCannotUse')} {vPartner.DisplayName} {t('willBeSignedOutOnAll')}
            </p>
            <button type="button" onClick={() => setConfirm(true)} disabled={bDemo} className="btn btn-danger-outline">
              {t('resetPwOf', { name: vPartner.DisplayName })}
            </button>
            {bConfirm && (
              <Sheet sTitle={t('resetPwOf', { name: vPartner.DisplayName })} onClose={() => (setConfirm(false), setMyPassword(''))}>
                <form onSubmit={resetPartner} className="space-y-3">
                  <FormField
                    sLabel={t('confirmWithYourPassword')}
                    type="password"
                    autoComplete="current-password"
                    value={sMyPassword}
                    onChange={(e) => setMyPassword(e.target.value)}
                    required
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => (setConfirm(false), setMyPassword(''))} className="btn">
                      {t('cancel')}
                    </button>
                    <button type="submit" disabled={bBusy || !sMyPassword} className="btn btn-danger">
                      {bBusy ? t('pleaseWait') : t('confirmReset')}
                    </button>
                  </div>
                </form>
              </Sheet>
            )}
          </div>
        )}
        {sTemp && (
          <div className="space-y-2">
            <Notice sType="ok">{t('temporaryPasswordFor')} {vPartner?.DisplayName} {t('shownOnlyOnce')}</Notice>
            <p className="select-all rounded-lg bg-sunken p-3 text-center font-mono text-xl tracking-wider">{sTemp}</p>
            <p className="text-xs text-muted">
              {t('giveItDirectlyInPersonPhone')}
            </p>
            <button type="button" onClick={() => setTemp('')} className="text-sm text-link hover:underline">
              {t('done')}
            </button>
          </div>
        )}
        <div className="mt-3">
          <Notice>{sError}</Notice>
        </div>
      </Section>
      <Section sKey="activity" sIcon="clock" nOrder={80} sTitle={t('activityLog')} sDesc={t('setDescActivity')}>
        <ActivityLog />
      </Section>
      <AppSettings />
      </HubBody>
    </div>
  )
}
