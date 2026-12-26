import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/index.css'
import App from './App.jsx'
import { AuthProvider } from './shared/AuthContext.jsx'
import ErrorBoundary from './shared/ErrorBoundary.jsx'
import { reloadOnce } from './shared/staleBuild.js'
import { applyAppearance, readSavedAppearance } from './shared/theme.js'
import { ToastProvider } from './shared/Toast.jsx'

// Vite: file JS versi lama gagal dimuat setelah deploy ulang -> muat ulang sekali (bukan layar putih)
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnce()) e.preventDefault()
})

// PWA: versi baru sudah aktif (service worker baru mengambil alih) -> muat ulang sekali, supaya tidak tertahan
// di tampilan versi lama sampai di-refresh manual. Juga cek versi baru setiap aplikasi dibuka kembali.
if ('serviceWorker' in navigator) {
  const bHadController = Boolean(navigator.serviceWorker.controller)
  let bReloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!bHadController || bReloaded) return // pemasangan pertama: tidak perlu muat ulang
    bReloaded = true
    window.location.reload()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then((r) => r?.update())
  })
}

applyAppearance(readSavedAppearance()) // tema terakhir di perangkat ini, sebelum data akun dimuat

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
