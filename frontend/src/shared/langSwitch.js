// Ganti bahasa: simpan ke akun (bila sudah masuk) lalu muat ulang halaman
import { setLang } from '../i18n/index.js'
import { apiFetch } from './api.service.js'
import { currentAccent, currentTheme } from './theme.js'

export async function changeLang(sNew, bSignedIn) {
  if (bSignedIn) {
    try {
      await apiFetch('/settings/appearance', { sMethod: 'PUT', vBody: { theme: currentTheme(), accent: currentAccent(), lang: sNew } })
    } catch {
      /* tetap ganti di perangkat ini */
    }
  }
  setLang(sNew)
}
