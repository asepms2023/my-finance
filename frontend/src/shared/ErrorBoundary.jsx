// =========================
// PENGAMAN LAYAR PUTIH
// - Setelah aplikasi di-deploy ulang, HP yang masih memakai versi lama (cache PWA) bisa gagal memuat
//   file JS yang sudah diganti (contoh: grafik Overview). Tanpa pengaman, React berhenti dan layar putih.
// - File versi lama gagal dimuat -> halaman dimuat ulang otomatis SEKALI (versi baru terambil).
// - Error lain -> tampil pesan + tombol Reload, bukan layar putih.
// =========================
import { Component } from 'react'
import { isStaleBuildError, reloadOnce } from './staleBuild.js'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { vErr: null }
  }

  static getDerivedStateFromError(vErr) {
    return { vErr }
  }

  componentDidCatch(vErr) {
    if (isStaleBuildError(vErr)) reloadOnce()
  }

  render() {
    if (!this.state.vErr) return this.props.children
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface p-6">
        <div className="max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
          <p className="text-lg font-semibold text-primary">Something went wrong</p>
          <p className="mt-2 text-sm text-slate-600">
            The app was probably just updated. Reload to get the latest version.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white"
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
