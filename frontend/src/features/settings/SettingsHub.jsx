// =========================
// SETTINGS HUB - halaman Settings seperti "Choose a project" (Rampio)
// - Tampilan: Kartu (bawaan) | Daftar | Semua bagian (buka-tutup seperti dulu); pilihan diingat per perangkat.
// - Kartu/Daftar: klik satu bagian -> hanya bagian itu yang tampil (?s=<kunci>), dengan tombol kembali.
//   Isi bagian lain tidak dimuat sama sekali, jadi halaman ringan dan tidak perlu menggulir jauh.
// - Cari: menyaring judul & keterangan bagian.
// - Urutan kartu memakai nOrder (CSS order) karena bagian berasal dari beberapa komponen.
// =========================
import { createContext, useContext, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Collapsible } from '../../shared/Collapsible.jsx'
import Icon from '../../shared/Icon.jsx'
import Segmented from '../../shared/Segmented.jsx'
import { useSticky } from '../../shared/sticky.js'
import { t } from '../../i18n/index.js'

const sINPUT = 'input'
const Ctx = createContext(null)

export function useSettingsHub() {
  const [vParams] = useSearchParams()
  const fnNav = useNavigate()
  const [sSaved, setView] = useSticky('settings.view', 'CARD')
  // HP: hanya Daftar dan Semua bagian (Kartu cocok untuk layar lebar); pilihan Kartu otomatis jadi Daftar
  const [bPhone, setPhone] = useState(() => window.matchMedia('(max-width: 639px)').matches)
  useEffect(() => {
    const vMq = window.matchMedia('(max-width: 639px)')
    const fn = () => setPhone(vMq.matches)
    vMq.addEventListener?.('change', fn)
    return () => vMq.removeEventListener?.('change', fn)
  }, [])
  const sView = bPhone && sSaved === 'CARD' ? 'LIST' : sSaved
  const [sQuery, setQuery] = useSticky('settings.q', '')
  const sKey = vParams.get('s') || (vParams.get('open') === 'notif' ? 'notif' : '')
  const sMode = sView === 'ALL' ? 'ALL' : sKey ? 'DETAIL' : 'HUB'
  const open = (k) => fnNav(`/settings?s=${k}`)
  // bagian dibuka: kembali ke atas halaman
  useEffect(() => {
    if (sKey) document.querySelector('main')?.scrollTo({ top: 0 })
  }, [sKey])
  return { sView, setView, sQuery, setQuery, sKey, sMode, open, bPhone }
}

export function HubProvider({ vHub, children }) {
  return <Ctx.Provider value={vHub}>{children}</Ctx.Provider>
}

// Satu bagian Settings: tampil sebagai kartu, baris daftar, bagian buka-tutup, atau isi penuh (detail)
export function Section({ sKey, sTitle, sDesc, sIcon = 'settings', nOrder = 50, children }) {
  const v = useContext(Ctx)
  const vStyle = { order: nOrder }
  if (!v || v.sMode === 'ALL') {
    return (
      <div style={vStyle} id={`set-${sKey}`} className="scroll-mt-4">
        <Collapsible sTitle={sTitle} sKey={`settings-${sKey}`} bForceOpen={v?.sKey === sKey}>
          {children}
        </Collapsible>
      </div>
    )
  }
  if (v.sMode === 'DETAIL') {
    if (v.sKey !== sKey) return null
    return (
      <section style={vStyle} className="card card-pad">
        <h2 className="mb-4 flex items-center gap-2.5 text-base font-semibold text-heading">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <Icon sName={sIcon} className="h-[18px] w-[18px]" />
          </span>
          {sTitle}
        </h2>
        {children}
      </section>
    )
  }
  const q = v.sQuery.trim().toLowerCase()
  if (q && !`${sTitle} ${sDesc || ''}`.toLowerCase().includes(q)) return null
  if (v.sView === 'LIST') {
    return (
      <button
        type="button"
        style={vStyle}
        onClick={() => v.open(sKey)}
        className="flex w-full items-center gap-3 border-t border-line px-4 py-3 text-left first:border-t-0 hover:bg-sunken"
      >
        <Icon sName={sIcon} className="h-[18px] w-[18px] shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-heading">{sTitle}</span>
          {sDesc && <span className="block text-xs text-muted">{sDesc}</span>}
        </span>
        <Icon sName="chevron-right" className="h-4 w-4 shrink-0 text-faint" />
      </button>
    )
  }
  return (
    <button
      type="button"
      style={vStyle}
      onClick={() => v.open(sKey)}
      className="card group flex items-start gap-3 p-4 text-left transition-colors hover:border-accent"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
        <Icon sName={sIcon} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-heading group-hover:text-accent">{sTitle}</span>
        {sDesc && <span className="mt-0.5 block text-xs leading-snug text-muted">{sDesc}</span>}
      </span>
      <Icon sName="chevron-right" className="mt-1 h-4 w-4 shrink-0 text-faint" />
    </button>
  )
}

// Bilah atas: cari + pilihan tampilan (hub/semua) atau tombol kembali (detail)
export function HubToolbar({ vHub }) {
  if (vHub.sMode === 'DETAIL') {
    return (
      <Link to="/settings" className="inline-flex items-center gap-1 text-sm font-semibold text-link hover:underline">
        ‹ {t('backToSettings')}
      </Link>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {vHub.sMode === 'HUB' && (
        <label className={`${sINPUT} flex min-w-0 flex-1 basis-48 items-center gap-2`}>
          <Icon sName="search" className="h-4 w-4 shrink-0 text-faint" />
          <input
            value={vHub.sQuery}
            onChange={(e) => vHub.setQuery(e.target.value)}
            placeholder={t('searchSettings')}
            className="min-w-0 flex-1 bg-transparent outline-none"
            aria-label={t('searchSettings')}
          />
        </label>
      )}
      <Segmented
        aOptions={[
          ...(vHub.bPhone ? [] : [['CARD', t('viewCards')]]),
          ['LIST', t('viewList')],
          ['ALL', t('viewAllSections')],
        ]}
        sValue={vHub.sView}
        onChange={vHub.setView}
        sLabel={t('settingsView')}
      />
    </div>
  )
}

// Wadah bagian sesuai tampilan
export function HubBody({ vHub, children }) {
  const sCls =
    vHub.sMode === 'HUB' && vHub.sView === 'CARD'
      ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'
      : vHub.sMode === 'HUB'
        ? 'card flex flex-col overflow-hidden p-0'
        : 'flex flex-col gap-4'
  return (
    <HubProvider vHub={vHub}>
      <div className={sCls}>{children}</div>
    </HubProvider>
  )
}
