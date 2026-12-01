// =========================
// ROUTING UTAMA
// =========================
import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './shared/AppLayout.jsx'
import PlaceholderPage from './shared/PlaceholderPage.jsx'
import { aMENU } from './shared/menu.js'
import LoginPage from './features/auth/LoginPage.jsx'
import OverviewPage from './features/overview/OverviewPage.jsx'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/overview" replace />} />
        <Route path="/overview" element={<OverviewPage />} />
        {aMENU
          .filter((vItem) => vItem.sPath !== '/overview')
          .map((vItem) => (
            <Route
              key={vItem.sPath}
              path={vItem.sPath}
              element={<PlaceholderPage sTitle={vItem.sLabel} sCode={vItem.sCode} />}
            />
          ))}
      </Route>

      <Route path="*" element={<Navigate to="/overview" replace />} />
    </Routes>
  )
}
