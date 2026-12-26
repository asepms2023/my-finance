// =========================
// LONCENG NOTIFIKASI (bar atas)
// - Tanda merah = jumlah belum dibaca. Dicek saat aplikasi dibuka, pindah halaman (maks 1x/menit) dan saat
//   aplikasi kembali dilihat. Isi daftar dimuat saat lonceng dibuka; teks ikut bahasa tampilan.
// - Laptop: panel di bawah lonceng. HP: lembar dari bawah.
// - Ketuk notifikasi: ditandai dibaca lalu membuka halaman terkait. Notifikasi disimpan 14 hari.
// =========================
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { apiFetch } from './api.service.js'
import Icon from './Icon.jsx'
import Sheet from './Sheet.jsx'
import { sLOCALE, t } from '../i18n/index.js'

const nCOUNT_GAP = 60000
const vSEV = { danger: 'border-l-danger', warn: 'border-l-warning', info: 'border-l-accent' }

function when(sIso) {
  const d = new Date(sIso)
  const dToday = new Date()
  const sTime = d.toLocaleTimeString(sLOCALE, { hour: '2-digit', minute: '2-digit' })
  const nDays = Math.round((new Date(dToday.toDateString()) - new Date(d.toDateString())) / 86400000)
  if (nDays === 0) return t('notifToday', { time: sTime })
  if (nDays === 1) return t('notifYesterday', { time: sTime })
  return `${d.toLocaleDateString(sLOCALE, { day: '2-digit', month: 'short' })} ${sTime}`
}

// tambahkan penanda unik agar halaman tujuan menggulir ulang ke baris yang sama
function withNonce(sPath) {
  if (!sPath) return '/overview'
  return sPath.includes('focus=') ? `${sPath}&n=${Date.now()}` : sPath
}

function NotifList({ vData, onOpen, onAll, bBusy }) {
  if (!vData) return <p className="p-4 text-sm text-muted">{t('loading')}</p>
  return (
    <div className="flex max-h-[70vh] flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-xs">
        <span className="flex-1 text-muted">
          {vData.Unread ? t('notifUnreadN', { n: vData.Unread }) : t('notifAllRead')}
        </span>
        {vData.Unread > 0 && (
          <button type="button" onClick={onAll} disabled={bBusy} className="font-semibold text-link hover:underline">
            {t('notifMarkAll')}
          </button>
        )}
      </div>
      {vData.Items.length === 0 ? (
        <p className="p-4 text-sm text-muted">{t('notifEmpty', { n: vData.KeepDays })}</p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
          {vData.Items.map((x) => (
            <li key={x.Id}>
              <button
                type="button"
                onClick={() => onOpen(x)}
                className={`block w-full border-l-[3px] px-4 py-2.5 text-left text-sm hover:bg-sunken ${vSEV[x.Sev] ?? vSEV.info} ${
                  x.Read ? 'opacity-70' : 'bg-accent-soft/40'
                }`}
              >
                <span className="flex items-start gap-2">
                  <span className={`min-w-0 flex-1 ${x.Read ? 'font-medium text-body' : 'font-semibold text-heading'}`}>{x.Title}</span>
                  {!x.Read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-danger" aria-label={t('notifUnread')} />}
                </span>
                <span className="mt-0.5 block text-body">{x.Text}</span>
                <span className="mt-1 block text-[11px] text-faint">{when(x.Created)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="border-t border-line px-4 py-2.5 text-xs">
        <Link to="/settings?open=notif" onClick={() => onOpen(null)} className="text-link hover:underline">
          {t('notifSettingsLink')}
        </Link>
      </div>
    </div>
  )
}

export default function NotifBell() {
  const vLocation = useLocation()
  const fnNav = useNavigate()
  const [nUnread, setUnread] = useState(0)
  const [bOpen, setOpen] = useState(false)
  const [vData, setData] = useState(null)
  const [bBusy, setBusy] = useState(false)
  const [bDesk, setDesk] = useState(() => window.matchMedia('(min-width: 1024px)').matches)
  const vLast = useRef(0)
  const vBox = useRef(null)

  const refreshCount = useCallback((bForce = false) => {
    if (!bForce && Date.now() - vLast.current < nCOUNT_GAP) return
    vLast.current = Date.now()
    apiFetch('/notify/count')
      .then((d) => setUnread(d.Unread))
      .catch(() => {})
  }, [])

  useEffect(() => refreshCount(), [vLocation.pathname, refreshCount])
  useEffect(() => {
    const fn = () => document.visibilityState === 'visible' && refreshCount()
    document.addEventListener('visibilitychange', fn)
    const vMq = window.matchMedia('(min-width: 1024px)')
    const fnMq = (e) => setDesk(e.matches)
    vMq.addEventListener('change', fnMq)
    return () => {
      document.removeEventListener('visibilitychange', fn)
      vMq.removeEventListener('change', fnMq)
    }
  }, [refreshCount])

  function load() {
    apiFetch('/notify/inbox')
      .then((d) => {
        setData(d)
        setUnread(d.Unread)
      })
      .catch(() => setData({ Unread: 0, Items: [], KeepDays: 14 }))
  }

  function toggle() {
    if (bOpen) return setOpen(false)
    setData(null)
    setOpen(true)
    load()
  }

  // laptop: tutup saat klik di luar panel
  useEffect(() => {
    if (!bOpen || !bDesk) return undefined
    const fn = (e) => vBox.current && !vBox.current.contains(e.target) && setOpen(false)
    const fnKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', fn)
    window.addEventListener('keydown', fnKey)
    return () => {
      document.removeEventListener('mousedown', fn)
      window.removeEventListener('keydown', fnKey)
    }
  }, [bOpen, bDesk])

  async function open(x) {
    setOpen(false)
    if (!x) return
    if (!x.Read) {
      setUnread((n) => Math.max(0, n - 1))
      apiFetch('/notify/read', { sMethod: 'POST', vBody: { ids: [x.Id] } }).catch(() => {})
    }
    fnNav(withNonce(x.Path))
  }

  async function readAll() {
    setBusy(true)
    try {
      await apiFetch('/notify/read', { sMethod: 'POST', vBody: { all: true } })
      setUnread(0)
      setData((d) => d && { ...d, Unread: 0, Items: d.Items.map((x) => ({ ...x, Read: true })) })
    } catch {
      /* dicoba lagi saat dibuka berikutnya */
    } finally {
      setBusy(false)
    }
  }

  const vList = <NotifList vData={vData} onOpen={open} onAll={readAll} bBusy={bBusy} />
  return (
    <div className="relative" ref={vBox}>
      <button
        type="button"
        onClick={toggle}
        className="icon-btn relative"
        title={t('notifications')}
        aria-label={nUnread ? t('notifUnreadN', { n: nUnread }) : t('notifications')}
        aria-expanded={bOpen}
      >
        <Icon sName="bell" />
        {nUnread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] leading-none font-bold text-white">
            {nUnread > 99 ? '99+' : nUnread}
          </span>
        )}
      </button>
      {bOpen && bDesk && (
        <div className="absolute top-full right-0 z-40 mt-2 w-[380px] overflow-hidden rounded-2xl border border-line bg-panel shadow-xl">
          <p className="border-b border-line px-4 py-3 text-sm font-bold text-heading">{t('notifications')}</p>
          {vList}
        </div>
      )}
      {bOpen && !bDesk && (
        <Sheet sTitle={t('notifications')} onClose={() => setOpen(false)}>
          <div className="-mx-5 -mb-2">{vList}</div>
        </Sheet>
      )}
    </div>
  )
}
