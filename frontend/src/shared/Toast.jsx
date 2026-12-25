// =========================
// NOTIFIKASI PROSES (gaya Rampio): selalu di kanan atas, tepat di bawah bar atas
// - success (hijau) 4 detik · error (merah) & warn (kuning) 10 detik + tombol tutup · info (biru) 4 detik
// - Paling banyak 3 sekaligus (yang lama digeser); pesan yang sama tidak ditumpuk
// Pemakaian: const toast = useToast(); toast.success('Saved'); toast.error('...'); toast.warn('...')
// =========================
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { t } from '../i18n/index.js'
import Icon from './Icon.jsx'

const ToastContext = createContext(null)
const nMAX = 3
const vLONG = { error: 1, warn: 1 }
const vICON = { success: 'check', error: 'alert', warn: 'alert', info: 'info' }
const vSTYLE = {
  success: 'border-success/35 border-l-success bg-success-soft text-success',
  error: 'border-danger/35 border-l-danger bg-danger-soft text-danger',
  warn: 'border-warning/35 border-l-warning bg-warning-soft text-warning',
  info: 'border-line border-l-accent bg-info-soft text-link',
}
let iNextId = 1

export function ToastProvider({ children }) {
  const [aToasts, setToasts] = useState([])
  const remove = useCallback((iId) => setToasts((a) => a.filter((v) => v.iId !== iId)), [])

  const push = useCallback(
    (sType, sMessage) => {
      const iId = iNextId++
      setToasts((a) => [...a.filter((v) => v.sMessage !== sMessage), { iId, sType, sMessage }].slice(-nMAX))
      setTimeout(() => remove(iId), vLONG[sType] ? 10_000 : 4000)
    },
    [remove],
  )

  const vApi = useMemo(
    () => ({
      success: (s) => push('success', s),
      error: (s) => push('error', s),
      warn: (s) => push('warn', s),
      info: (s) => push('info', s),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={vApi}>
      {children}
      <div className="pointer-events-none fixed top-[72px] right-4 z-[60] grid w-[min(380px,calc(100vw-32px))] justify-items-end gap-2">
        {aToasts.map((v) => (
          <div
            key={v.iId}
            role={vLONG[v.sType] ? 'alert' : 'status'}
            className={`pointer-events-auto flex max-w-full items-start gap-2.5 rounded-xl border border-l-4 px-4 py-3 text-sm font-medium shadow-xl ${vSTYLE[v.sType]}`}
          >
            <Icon sName={vICON[v.sType]} className="mt-px h-[18px] w-[18px]" />
            <p className="min-w-0 break-words">{v.sMessage}</p>
            {vLONG[v.sType] && (
              <button type="button" onClick={() => remove(v.iId)} aria-label={t('close')} className="-my-1 -mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-black/5">
                <Icon sName="close" className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

// eslint-disable-next-line react/only-export-components
export function useToast() {
  return useContext(ToastContext)
}
