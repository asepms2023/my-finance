// =========================
// MODE DEMO: unduhan (template Excel, export Excel, arsip ZIP) dimatikan. Server juga menolaknya (403),
// jadi ini hanya supaya tombolnya tidak muncul.
// =========================
import { useAuth } from './AuthContext.jsx'

export function useDemo() {
  return Boolean(useAuth()?.vUser?.Demo)
}
