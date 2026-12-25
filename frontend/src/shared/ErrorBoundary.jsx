// =========================
// PENGAMAN LAYAR PUTIH
// - Setelah aplikasi di-deploy ulang, HP yang masih memakai versi lama (cache PWA) bisa gagal memuat
//   file JS yang sudah diganti (contoh: grafik Overview). Tanpa pengaman, React berhenti dan layar putih.
// - File versi lama gagal dimuat -> halaman dimuat ulang otomatis SEKALI (versi baru terambil).
// - Error lain -> tampil pesan + tombol Reload, bukan layar putih.
// =========================
import { Component } from 'react'
import { isStaleBuildError, reloadOnce } from './staleBuild.js'
import { t } from '../i18n/index.js'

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
      <div className="flex min-h-screen items-center justify-center bg-sunken p-6">
        <div className="card max-w-sm p-6 text-center">
          <p className="text-lg font-semibold text-heading">{t('somethingWentWrong')}</p>
          <p className="mt-2 text-sm text-muted">
            {t('theAppWasProbablyJustUpdated')}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 btn btn-primary"
          >
            {t('reload')}
          </button>
        </div>
      </div>
    )
  }
}
