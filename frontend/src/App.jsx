// =========================
// ROUTING UTAMA
// =========================
import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './shared/AppLayout.jsx'
import PlaceholderPage from './shared/PlaceholderPage.jsx'
import RequireAuth from './shared/RequireAuth.jsx'
import { aMENU } from './shared/menu.js'
import ChangePasswordPage from './features/auth/ChangePasswordPage.jsx'
import ForgotPasswordPage from './features/auth/ForgotPasswordPage.jsx'
import LoginPage from './features/auth/LoginPage.jsx'
import { t, useLang } from './i18n/index.js'

// Halaman dimuat saat dibuka (file JS per halaman) -> pembukaan pertama lebih cepat, terutama di HP
const OverviewPage = lazy(() => import('./features/overview/OverviewPage.jsx'))
const ClosingPage = lazy(() => import('./features/closing/ClosingPage.jsx'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage.jsx'))
const WalletsPage = lazy(() => import('./features/wallets/WalletsPage.jsx'))
const TransactionsPage = lazy(() => import('./features/transactions/TransactionsPage.jsx'))
const TransfersPage = lazy(() => import('./features/transfers/TransfersPage.jsx'))
const InstallmentsPage = lazy(() => import('./features/installments/InstallmentsPage.jsx'))
const GoalsPage = lazy(() => import('./features/goals/GoalsPage.jsx'))
const BudgetsPage = lazy(() => import('./features/budgets/BudgetsPage.jsx'))
const AdvisorPage = lazy(() => import('./features/advisor/AdvisorPage.jsx'))
const GoalDetailPage = lazy(() => import('./features/goals/detail/GoalDetailPage.jsx'))

export default function App() {
  useLang() // ganti bahasa: seluruh halaman digambar ulang (tanpa memuat ulang)
  const vPAGES = {
    '/overview': <OverviewPage />,
    '/closing': <ClosingPage />,
    '/settings': <SettingsPage />,
    '/wallets': <WalletsPage />,
    '/transactions': <TransactionsPage />,
    '/transfers': <TransfersPage />,
    '/installments': <InstallmentsPage />,
    '/savings': <GoalsPage />,
    '/budgets': <BudgetsPage />,
    '/paylater-advisor': <AdvisorPage />,
  }

  return (
    <Routes>
      {/* Halaman publik */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />

      {/* Halaman yang wajib login */}
      <Route element={<RequireAuth />}>
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/overview" replace />} />
          <Route path="/savings/:goalId" element={<Suspense fallback={<p className="text-sm text-muted">{t('loading')}</p>}><GoalDetailPage /></Suspense>} />
          {aMENU.map((vItem) => (
            <Route
              key={vItem.sPath}
              path={vItem.sPath}
              element={<Suspense fallback={<p className="text-sm text-muted">{t('loading')}</p>}>{vPAGES[vItem.sPath] ?? <PlaceholderPage sTitle={vItem.sLabel} sCode={vItem.sCode} />}</Suspense>}
            />
          ))}
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/overview" replace />} />
    </Routes>
  )
}
