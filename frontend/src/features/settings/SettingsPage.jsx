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
import { Collapsible } from '../../shared/Collapsible.jsx'
import AppSettings from './AppSettings.jsx'
import AppearanceCard from './AppearanceCard.jsx'

// Semua bagian bisa dibuka-tutup, tertutup saat halaman dibuka
function Section({ sTitle, children }) {
  return <Collapsible sTitle={sTitle}>{children}</Collapsible>
}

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
      toast.success('Profile updated')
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
      <FormField sLabel="Display name" value={sDisplay} maxLength={50} onChange={(e) => setDisplay(e.target.value)} required />
      <FormField
        sLabel="Username"
        value={sUsername}
        maxLength={30}
        autoCapitalize="none"
        onChange={(e) => setUsername(e.target.value.toLowerCase())}
        sHint="3-30 characters: lowercase letters, numbers, dot, underscore"
        required
      />
      {bUsernameChanged && (
        <FormField
          sLabel="Current password (required to change username)"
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
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {bBusy ? 'Please wait…' : 'Save'}
        </button>
        <button type="button" onClick={onClose} className="rounded-lg border border-line-strong px-4 py-2 text-sm">
          Cancel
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

  useEffect(() => {
    apiFetch('/users').then(setUsers).catch((vErr) => setError(vErr.message))
  }, [])

  const vPartner = aUsers.find((v) => !v.IsMe)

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
      toast.success('Temporary password created')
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
    <div className="mx-auto max-w-2xl space-y-4">
      <Section sTitle="My Account">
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
              <dt className="text-muted">Name</dt>
              <dd>{vUser?.DisplayName}</dd>
              <dt className="text-muted">Username</dt>
              <dd>{vUser?.Username}</dd>
              <dt className="text-muted">Primary email</dt>
              <dd className="break-all">{vUser?.EmailPrimary}</dd>
              <dt className="text-muted">Secondary email</dt>
              <dd className="break-all">{vUser?.EmailSecondary || '-'}</dd>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEdit(true)}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white"
              >
                Edit profile
              </button>
              <Link
                to="/change-password"
                className="rounded-lg border border-line-strong px-4 py-2 text-sm font-semibold text-body"
              >
                Change password
              </Link>
              <button
                type="button"
                onClick={logoutAll}
                className="rounded-lg border border-line-strong px-4 py-2 text-sm font-semibold text-body"
              >
                Sign out all devices
              </button>
            </div>
          </>
        )}
      </Section>

      <Section sTitle="Appearance">
        <AppearanceCard />
      </Section>

      <Section sTitle="Reset Partner Password">
        {!vPartner && !sError && <p className="text-sm text-muted">No partner account yet.</p>}
        {vPartner && !sTemp && (
          <form onSubmit={resetPartner} className="space-y-3">
            <p className="text-sm text-muted">
              Use this if <b>{vPartner.DisplayName}</b> forgot their password and cannot use the email code. A
              temporary password (valid 24 hours) will be shown once. {vPartner.DisplayName} will be signed out on all
              devices.
            </p>
            {!bConfirm ? (
              <button
                type="button"
                onClick={() => setConfirm(true)}
                className="rounded-lg border border-danger px-4 py-2 text-sm font-semibold text-danger"
              >
                Reset {vPartner.DisplayName}&apos;s password
              </button>
            ) : (
              <>
                <FormField
                  sLabel="Confirm with YOUR password"
                  type="password"
                  autoComplete="current-password"
                  value={sMyPassword}
                  onChange={(e) => setMyPassword(e.target.value)}
                  required
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={bBusy || !sMyPassword}
                    className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {bBusy ? 'Please wait…' : 'Confirm reset'}
                  </button>
                  <button
                    type="button"
                    onClick={() => (setConfirm(false), setMyPassword(''))}
                    className="rounded-lg border border-line-strong px-4 py-2 text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </form>
        )}
        {sTemp && (
          <div className="space-y-2">
            <Notice sType="ok">Temporary password for {vPartner?.DisplayName} (shown only once):</Notice>
            <p className="select-all rounded-lg bg-sunken p-3 text-center font-mono text-xl tracking-wider">{sTemp}</p>
            <p className="text-xs text-muted">
              Give it directly (in person / phone). Valid 24 hours; they must set a new password after signing in.
            </p>
            <button type="button" onClick={() => setTemp('')} className="text-sm text-link hover:underline">
              Done
            </button>
          </div>
        )}
        <div className="mt-3">
          <Notice>{sError}</Notice>
        </div>
      </Section>
      <AppSettings Section={Section} />
    </div>
  )
}
