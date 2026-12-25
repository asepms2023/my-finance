// =========================
// MENU AKUN (klik avatar di pojok kanan atas): nama & email, Akun saya, Ganti password, Keluar
// Tertutup dengan memilih, klik di luar, atau Esc
// =========================
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../i18n/index.js'
import { useAuth } from './AuthContext.jsx'
import Icon from './Icon.jsx'
import { initials } from './initials.js'

export default function UserMenu({ className = '' }) {
  const { vUser, logout } = useAuth()
  const vNavigate = useNavigate()
  const refBox = useRef(null)
  const [bOpen, setOpen] = useState(false)

  useEffect(() => {
    if (!bOpen) return undefined
    const fnClick = (e) => !refBox.current?.contains(e.target) && setOpen(false)
    const fnKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', fnClick)
    document.addEventListener('keydown', fnKey)
    return () => {
      document.removeEventListener('mousedown', fnClick)
      document.removeEventListener('keydown', fnKey)
    }
  }, [bOpen])

  const aItems = [
    ['user', t('myAccount'), () => vNavigate('/settings')],
    ['lock', t('changePassword'), () => vNavigate('/change-password')],
    ['logout', t('signOut'), () => logout()],
  ]
  return (
    <div ref={refBox} className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen((b) => !b)} aria-haspopup="menu" aria-expanded={bOpen} aria-label={t('account')} title={vUser?.DisplayName} className="grid rounded-full ring-offset-2 ring-offset-panel focus-visible:ring-2 focus-visible:ring-accent">
        <span className="avatar bg-brand-blue">{initials(vUser?.DisplayName)}</span>
      </button>
      {bOpen && (
        <div role="menu" className="absolute top-full right-0 z-40 mt-2 grid w-64 rounded-xl border border-line bg-panel p-1 shadow-xl">
          <div className="mb-1 border-b border-line px-3 py-2.5">
            <b className="block truncate text-sm text-ink">{vUser?.DisplayName}</b>
            <span className="block truncate text-xs text-muted">{vUser?.EmailPrimary || `@${vUser?.Username}`}</span>
          </div>
          {aItems.map(([sIcon, sText, fn]) => (
            <button
              key={sIcon}
              type="button"
              role="menuitem"
              onClick={() => (setOpen(false), fn())}
              className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold hover:bg-sunken ${sIcon === 'logout' ? 'text-danger' : 'text-ink'}`}
            >
              <Icon sName={sIcon} className="h-4 w-4 text-muted" />
              {sText}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
