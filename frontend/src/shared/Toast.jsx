// =========================
// POPUP NOTIFIKASI (toast): berhasil / gagal, hilang otomatis
// Pemakaian: const toast = useToast(); toast.success('Saved'); toast.error('...')
// =========================
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import Icon from './Icon.jsx'

const ToastContext = createContext(null)
let iNextId = 1

export function ToastProvider({ children }) {
  const [aToasts, setToasts] = useState([])

  const remove = useCallback((iId) => setToasts((a) => a.filter((v) => v.iId !== iId)), [])

  const push = useCallback(
    (sType, sMessage) => {
      const iId = iNextId++
      setToasts((a) => [...a.slice(-2), { iId, sType, sMessage }])
      setTimeout(() => remove(iId), sType === 'error' ? 6000 : 3000)
    },
    [remove],
  )

  const vApi = useMemo(
    () => ({ success: (s) => push('success', s), error: (s) => push('error', s), info: (s) => push('info', s) }),
    [push],
  )

  const vStyle = {
    success: 'border-success bg-success-soft text-success',
    error: 'border-danger bg-danger-soft text-danger',
    info: 'border-accent bg-info-soft text-link',
  }
  const vIcon = { success: 'check', error: 'close', info: 'info' }

  return (
    <ToastContext.Provider value={vApi}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:items-end">
        {aToasts.map((v) => (
          <div
            key={v.iId}
            role={v.sType === 'error' ? 'alert' : 'status'}
            onClick={() => remove(v.iId)}
            className={`pointer-events-auto flex w-full max-w-sm cursor-pointer items-start gap-2 rounded-xl border-l-4 px-4 py-3 text-sm font-medium shadow-lg ${vStyle[v.sType]}`}
          >
            <Icon sName={vIcon[v.sType]} className="mt-0.5 h-4 w-4" />
            <span>{v.sMessage}</span>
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
