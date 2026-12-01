// Penjaga halaman: wajib login; wajib ganti password sementara lebih dulu
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'

export default function RequireAuth() {
  const { vUser } = useAuth()
  const vLocation = useLocation()

  if (vUser === undefined) {
    return <div className="flex h-full items-center justify-center text-sm text-slate-500">Loading…</div>
  }
  if (!vUser) return <Navigate to="/login" replace state={{ sFrom: vLocation.pathname }} />
  if (vUser.MustChangePassword && vLocation.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />
  }
  return <Outlet />
}
