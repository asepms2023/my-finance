// Ganti bahasa: langsung berlaku di layar, lalu disimpan ke akun (bila sudah masuk) di belakang layar
import { setLang } from '../i18n/index.js'
import { apiFetch } from './api.service.js'
import { clearMem } from './swr.js'
import { currentAccent, currentTheme } from './theme.js'

export function changeLang(sNew, bSignedIn) {
  clearMem() // data tersimpan di memori masih berbahasa lama
  setLang(sNew)
  if (bSignedIn) {
    apiFetch('/settings/appearance', { sMethod: 'PUT', vBody: { theme: currentTheme(), accent: currentAccent(), lang: sNew } }).catch(() => {
      /* gagal menyimpan: pilihan tetap berlaku di perangkat ini */
    })
  }
}
