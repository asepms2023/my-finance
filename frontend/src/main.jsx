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
