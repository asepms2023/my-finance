// =========================
// LAYOUT UTAMA
// - Laptop: menu kiri (bisa disembunyikan, diingat browser) + bar atas
// - HP: bar atas ringkas + menu bawah (Overview, Transactions, ⊕, Budgets, More); More = menu geser lengkap
// =========================
import { NotesIntro } from './Explain.jsx'
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { apiFetch } from './api.service.js'
import { useAuth } from './AuthContext.jsx'
import { fmtDate } from './dates.js'
import Icon from './Icon.jsx'
import LangToggle from './LangToggle.jsx'
import NotifBell from './NotifBell.jsx'
import UserMenu from './UserMenu.jsx'
import { initials } from './initials.js'
import Logo from './Logo.jsx'
import { aMENU, aMENU_GROUPS } from './menu.js'
import StudioBadge from './StudioBadge.jsx'
import { applyAppearance, currentAccent } from './theme.js'
import useTheme from './useTheme.js'
import { useScrollMemory } from './scrollMemory.js'
import AppLock from './AppLock.jsx'
import { DemoBanner } from './DemoParts.jsx'
import { t } from '../i18n/index.js'

const QuickAdd = lazy(() => import('./QuickAdd.jsx')) // form transaksi dimuat saat ⊕ ditekan

const sKEY = 'myf_sidebar_slim'
const sKEY_GROUPS = 'myf_menu_collapsed'

function readJson(sKey, vDefault) {
  try {
    return JSON.parse(window.localStorage.getItem(sKey) ?? 'null') ?? vDefault
  } catch {
    return vDefault
  }
}

function saveJson(sKey, v) {
  try {
    window.localStorage.setItem(sKey, JSON.stringify(v))
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
}

function MenuItem({ vItem, onPick, bSlim }) {
  return (
    <NavLink
      to={vItem.sPath}
      onClick={onPick}
      title={bSlim ? vItem.sLabel : vItem.sHint}
      aria-label={bSlim ? vItem.sLabel : undefined}
      className={({ isActive }) => `nav-item ${bSlim ? 'justify-center px-0' : ''} ${isActive ? 'nav-item-active' : ''}`}
    >
      <span className="nav-no"><Icon sName={vItem.sIcon} className="h-4 w-4" /></span>
      {!bSlim && <span className="min-w-0 flex-1 truncate">{vItem.sLabel}</span>}
    </NavLink>
  )
}

// Laptop: menu bisa diciutkan jadi kolom ikon (tombol panel di kepala menu), seperti Rampio
function useDesktop() {
  const [bDesk, setDesk] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => {
    const vMq = window.matchMedia('(min-width: 1024px)')
    const fn = (e) => setDesk(e.matches)
    vMq.addEventListener('change', fn)
    return () => vMq.removeEventListener('change', fn)
  }, [])
  return bDesk
}

function SideMenu({ vUser, onPick, onLogout, bSlim, onToggleSlim, bDesk }) {
  const vLocation = useLocation()
  const [aCollapsed, setCollapsed] = useState(() => readJson(sKEY_GROUPS, []))
  function toggleGroup(sKey) {
    setCollapsed((a) => {
      const aNext = a.includes(sKey) ? a.filter((k) => k !== sKey) : [...a, sKey]
      saveJson(sKEY_GROUPS, aNext)
      return aNext
    })
  }
  return (
    <div className={`flex min-h-full flex-col py-4 ${bSlim ? 'items-center px-2' : 'px-3'}`}>
      <div className={`flex gap-2 pb-4 ${bSlim ? 'flex-col items-center' : 'items-start px-2'}`}>
        <Logo bTagline={!bSlim} bMark={bSlim} className={bSlim ? '' : 'min-w-0 flex-1'} />
        {bDesk && (
          <button
            type="button"
            onClick={onToggleSlim}
            title={t(bSlim ? 'sideWide' : 'sideSlim')}
            aria-label={t(bSlim ? 'sideWide' : 'sideSlim')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-nav-muted hover:bg-sunken hover:text-ink"
          >
            <Icon sName="panel" className={`h-[18px] w-[18px] transition-transform ${bSlim ? 'rotate-180' : ''}`} />
          </button>
        )}
        {!bDesk && (
          <button type="button" onClick={onPick} title={t('closeMenu')} aria-label={t('closeMenu')} className="icon-btn shrink-0">
            <Icon sName="close" />
          </button>
        )}
      </div>
      <nav className={`space-y-0.5 ${bSlim ? 'w-full' : ''}`}>
        {aMENU_GROUPS.map((vGroup) => {
          const bHasActive = vGroup.aItems.some((v) => vLocation.pathname.startsWith(v.sPath))
          const bOpen = bSlim || !vGroup.sTitle || bHasActive || !aCollapsed.includes(vGroup.sKey)
          return (
            <div key={vGroup.sKey}>
              {vGroup.sTitle && bSlim && <hr className="mx-2 my-2 border-nav-line" />}
              {vGroup.sTitle && !bSlim && (
                <button
                  type="button"
                  onClick={() => toggleGroup(vGroup.sKey)}
                  aria-expanded={bOpen}
                  className="flex w-full items-center gap-1 px-2.5 pt-4 pb-1.5 text-left text-[11px] font-semibold tracking-wider text-nav-muted uppercase hover:text-nav-ink"
                >
                  <span className="flex-1">{vGroup.sTitle}</span>
                  <Icon sName="chevron-right" className={`h-3.5 w-3.5 transition-transform ${bOpen ? 'rotate-90' : ''}`} />
                </button>
              )}
              {bOpen && vGroup.aItems.map((vItem) => <MenuItem key={vItem.sPath} vItem={vItem} onPick={onPick} bSlim={bSlim} />)}
            </div>
          )
        })}
      </nav>
      <div className={`mt-auto pt-6 ${bSlim ? 'w-full' : ''}`}>
        <div className={`flex gap-2.5 border-t border-nav-line pt-4 ${bSlim ? 'flex-col items-center' : 'items-center px-2'}`}>
          <span className="avatar bg-brand-blue" title={vUser?.DisplayName}>
            {initials(vUser?.DisplayName)}
          </span>
          {!bSlim && (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{vUser?.DisplayName}</span>
            <span className="block truncate text-[11px] text-nav-muted">@{vUser?.Username}</span>
          </span>
          )}
          <button type="button" onClick={onLogout} title={t('signOut')} aria-label={t('signOut')} className="rounded-lg p-2 text-nav-muted hover:bg-sunken hover:text-ink">
            <Icon sName="logout" />
          </button>
        </div>
        <p className={`pt-3 text-[11px] text-nav-muted ${bSlim ? 'text-center' : 'px-2'}`}>
          <StudioBadge bMarkOnly={bSlim} />
        </p>
      </div>
    </div>
  )
}

// Penanda periode berjalan; arahkan kursor / ketuk untuk tanggal lengkap
function PeriodChip({ vPeriod, bShort }) {
  if (!vPeriod) return null
  const sRange = `${fmtDate(vPeriod.Start)} – ${fmtDate(vPeriod.End)}`
  return (
    <span className="chip" title={t('periodLabelRange', { label: vPeriod.Label, range: sRange })}>
      {!bShort && t('period5')}
      <b className="font-semibold text-ink">{vPeriod.Label}</b>
      {/* HP sempit (< 400px): hanya bulan, supaya judul halaman tidak terpotong; rentang tanggal ada di tooltip */}
      <span className={bShort ? 'hidden min-[400px]:inline' : ''}>
        {' '}
        {t('day')} {vPeriod.Day}
      </span>
      {!bShort && t('ofDays', { days: vPeriod.Days })}
    </span>
  )
}

function ThemeToggle() {
  const sTheme = useTheme()
  function toggle() {
    const sNext = sTheme === 'dark' ? 'light' : 'dark'
    const sAccent = currentAccent()
    applyAppearance({ Theme: sNext, Accent: sAccent })
    apiFetch('/settings/appearance', { sMethod: 'PUT', vBody: { theme: sNext, accent: sAccent } }).catch(() => {})
  }
  return (
    <button type="button" onClick={toggle} className="icon-btn" title={sTheme === 'dark' ? t('lightMode') : t('darkMode')} aria-label={t('switchTheme')}>
      <Icon sName={sTheme === 'dark' ? 'sun' : 'moon'} />
    </button>
  )
}

function BottomNav({ onAdd, onMore }) {
  const sItem = ({ isActive }) => `flex flex-1 flex-col items-center gap-1 py-2 text-[11px] ${isActive ? 'font-semibold text-link' : 'text-muted'}`
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex items-end border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label={t('main')}>
      <NavLink to="/overview" className={sItem}>
        <Icon sName="home" className="h-5 w-5" />
        Overview
      </NavLink>
      <NavLink to="/transactions" className={sItem}>
        <Icon sName="list" className="h-5 w-5" />
        Transactions
      </NavLink>
      <div className="flex flex-1 justify-center">
        <button type="button" onClick={onAdd} aria-label={t('add')} className="-mt-6 mb-2 grid h-13 w-13 place-items-center rounded-2xl bg-accent text-on-accent shadow-lg shadow-accent/30">
          <Icon sName="plus" className="h-6 w-6" />
        </button>
      </div>
      <NavLink to="/budgets" className={sItem}>
        <Icon sName="pie" className="h-5 w-5" />
        Budgets
      </NavLink>
      <button type="button" onClick={onMore} className="flex flex-1 flex-col items-center gap-1 py-2 text-[11px] text-muted">
        <Icon sName="more" className="h-5 w-5" />
        More
      </button>
    </nav>
  )
}

export default function AppLayout() {
  const { vUser, logout } = useAuth()
  const vLocation = useLocation()
  const [bMenuOpen, setMenuOpen] = useState(false)
  const [bSlimPref, setSlimPref] = useState(() => readJson(sKEY, false) === true)
  const bDesk = useDesktop()
  const bSlim = bDesk && bSlimPref // di HP menu geser selalu lebar
  // HP: menu geser ditutup dengan tombol ✕, ketuk area gelap, atau tombol Esc
  useEffect(() => {
    if (!bMenuOpen) return undefined
    const fn = (e) => e.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  }, [bMenuOpen])
  const [bAdd, setAdd] = useState(false)
  const [vPeriod, setPeriod] = useState(null)
  const refMain = useRef(null)
  useScrollMemory(refMain) // kembali ke menu sebelumnya = posisi gulir terakhir
  const vActive = aMENU.find((vItem) => vLocation.pathname.startsWith(vItem.sPath))

  useEffect(() => {
    apiFetch('/periods/current')
      .then(setPeriod)
      .catch(() => {})
  }, [])
  const closeAdd = useCallback(() => setAdd(false), [])

  function toggleSlim() {
    setSlimPref((b) => (saveJson(sKEY, !b), !b))
  }

  return (
    <div className="flex h-full">
      <AppLock />
      {/* Menu geser (HP) */}
      {bMenuOpen && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMenuOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 shrink-0 overflow-y-auto border-r border-nav-line bg-nav transition-[transform,width] lg:static lg:z-auto lg:translate-x-0 ${
          bMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${bSlim ? 'w-16' : 'w-64'}`}
      >
        <SideMenu vUser={vUser} onPick={() => setMenuOpen(false)} onLogout={() => logout()} bSlim={bSlim} onToggleSlim={toggleSlim} bDesk={bDesk} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {vUser?.Demo && <DemoBanner />}
        <header className="flex h-16 shrink-0 items-center gap-2 border-b border-line bg-panel px-4 sm:gap-3 lg:px-7">
          <span className="shrink-0 lg:hidden">
            <Logo bMark />
          </span>
          <h1 className="line-clamp-2 min-w-0 text-[15px] leading-tight font-semibold break-words text-heading max-[359px]:text-[13px] sm:text-base lg:text-lg">
            {/* HP sangat kecil: judul panjang memakai versi pendek bila ada */}
            {vActive?.sShort ? (
              <>
                <span className="max-[359px]:hidden">{vActive.sLabel}</span>
                <span className="hidden max-[359px]:inline">{vActive.sShort}</span>
              </>
            ) : (
              (vActive?.sLabel ?? 'myfinaa')
            )}
          </h1>
          <span className="hidden md:inline-flex">
            <PeriodChip vPeriod={vPeriod} />
          </span>
          <div className="ml-auto flex items-center gap-2">
            <span className="md:hidden">
              <PeriodChip vPeriod={vPeriod} bShort />
            </span>
            <NotifBell />
            <LangToggle bSignedIn />
            {/* HP: tombol tema disembunyikan agar judul halaman muat (tema tetap bisa diganti di Settings › Tampilan) */}
            <span className="hidden sm:inline-flex">
              <ThemeToggle />
            </span>
            <UserMenu className="hidden lg:block" />
          </div>
        </header>

        <main ref={refMain} className="flex-1 overflow-y-auto p-4 pb-28 lg:p-7 lg:pb-10">
          <NotesIntro />
          <Outlet />
          <p className="mt-8 text-center text-[11px] text-faint lg:hidden">
            <StudioBadge />
          </p>
        </main>
      </div>

      <BottomNav onAdd={() => setAdd(true)} onMore={() => setMenuOpen(true)} />
      {bAdd && (
        <Suspense fallback={null}>
          <QuickAdd onClose={closeAdd} />
        </Suspense>
      )}
    </div>
  )
}
