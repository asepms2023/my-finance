// =========================
// LAYOUT UTAMA: header + sidebar (desktop) / menu geser (mobile)
// Tombol hamburger: mobile = buka menu geser; desktop = sembunyikan/tampilkan sidebar (diingat browser)
// =========================
import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'
import { aMENU } from './menu.js'

const sKEY = 'myf_sidebar_hidden'

function readHidden() {
  try {
    return window.localStorage.getItem(sKEY) === '1'
  } catch {
    return false
  }
}

export default function AppLayout() {
  const [bMenuOpen, setMenuOpen] = useState(false)
  const [bHidden, setHidden] = useState(readHidden) // desktop saja

  function toggleMenu() {
    if (window.matchMedia('(min-width: 1024px)').matches) {
      setHidden((b) => {
        try {
          window.localStorage.setItem(sKEY, b ? '0' : '1')
        } catch {
          /* penyimpanan browser tidak tersedia */
        }
        return !b
      })
    } else {
      setMenuOpen(true)
    }
  }
  const { vUser, logout } = useAuth()
  const vLocation = useLocation()
  const vActive = aMENU.find((vItem) => vLocation.pathname.startsWith(vItem.sPath))

  return (
    <div className="flex h-full">
      {/* Latar gelap saat menu mobile terbuka */}
      {bMenuOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 transform overflow-y-auto bg-primary text-white transition-transform lg:static lg:translate-x-0 ${
          bMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${bHidden ? 'lg:hidden' : ''}`}
      >
        <div className="flex h-16 items-center px-5 text-lg font-bold tracking-wide">MY FINANCE</div>
        <nav className="px-3 pb-6">
          {aMENU.map((vItem) => (
            <NavLink
              key={vItem.sPath}
              to={vItem.sPath}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `mb-1 block rounded-lg px-3 py-2.5 text-sm ${
                  isActive ? 'bg-accent font-semibold text-white' : 'text-slate-200 hover:bg-white/10'
                }`
              }
            >
              {vItem.sLabel}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Konten */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-3 bg-white px-4 shadow-sm">
          <button
            type="button"
            aria-label="Toggle menu"
            title="Show / hide menu"
            className="rounded-lg p-2 text-primary hover:bg-surface"
            onClick={toggleMenu}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <h2 className="truncate text-base font-semibold text-primary">{vActive?.sLabel ?? 'MY FINANCE'}</h2>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm text-slate-600 sm:inline">{vUser?.DisplayName}</span>
            <button
              type="button"
              onClick={() => logout()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-surface"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
