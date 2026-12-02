// =========================
// LAYOUT UTAMA: header + sidebar (desktop) / menu geser (mobile)
// Tombol hamburger: mobile = buka menu geser; desktop = sembunyikan/tampilkan sidebar (diingat browser)
// =========================
import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'
import { aMENU, aMENU_GROUPS } from './menu.js'

const sKEY = 'myf_sidebar_hidden'
const sKEY_GROUPS = 'myf_menu_collapsed'

function readCollapsed() {
  try {
    return JSON.parse(window.localStorage.getItem(sKEY_GROUPS) || '[]')
  } catch {
    return []
  }
}

function MenuItem({ vItem, onPick }) {
  return (
    <NavLink
      to={vItem.sPath}
      onClick={onPick}
      title={vItem.sHint}
      className={({ isActive }) =>
        `mb-1 flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm ${
          isActive ? 'bg-accent font-semibold text-white' : 'text-slate-200 hover:bg-white/10'
        }`
      }
    >
      {vItem.nNo && (
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs">{vItem.nNo}</span>
      )}
      <span className="min-w-0 flex-1 truncate">{vItem.sLabel}</span>
    </NavLink>
  )
}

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
  const [aCollapsed, setCollapsed] = useState(readCollapsed)

  function toggleGroup(sKey) {
    setCollapsed((a) => {
      const aNext = a.includes(sKey) ? a.filter((k) => k !== sKey) : [...a, sKey]
      try {
        window.localStorage.setItem(sKEY_GROUPS, JSON.stringify(aNext))
      } catch {
        /* penyimpanan browser tidak tersedia */
      }
      return aNext
    })
  }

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
          {aMENU_GROUPS.map((vGroup) => {
            const bHasActive = vGroup.aItems.some((v) => vLocation.pathname.startsWith(v.sPath))
            const bOpen = !vGroup.sTitle || bHasActive || !aCollapsed.includes(vGroup.sKey)
            return (
              <div key={vGroup.sKey} className="mb-2">
                {vGroup.sTitle && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(vGroup.sKey)}
                    className="flex w-full items-center gap-1 px-3 pt-3 pb-1 text-left text-xs font-semibold tracking-wider text-slate-400 uppercase hover:text-slate-200"
                  >
                    <span className="flex-1">{vGroup.sTitle}</span>
                    <span className={`transition-transform ${bOpen ? 'rotate-90' : ''}`}>›</span>
                  </button>
                )}
                {bOpen && vGroup.aItems.map((vItem) => <MenuItem key={vItem.sPath} vItem={vItem} onPick={() => setMenuOpen(false)} />)}
              </div>
            )
          })}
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
