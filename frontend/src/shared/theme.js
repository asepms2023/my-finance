// =========================
// TEMA & WARNA AKSEN PER PENGGUNA
// - Nilai resmi disimpan di server (Settings → Appearance) dan ikut ke semua perangkat.
// - Salinan di browser hanya agar halaman tidak berkedip putih sebelum data akun dimuat.
// =========================
export const sDEFAULT_THEME = 'light'
export const sDEFAULT_ACCENT = '#047857'
export const nMIN_CONTRAST = 4.5
const sKEY = 'myf_appearance'

function lum(sHex) {
  const a = [1, 3, 5].map((i) => parseInt(sHex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = a.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const isHex = (s) => /^#[0-9a-fA-F]{6}$/.test(s || '')

// rasio kontras warna terhadap putih (tulisan putih di tombol, tautan di latar putih)
export function contrastWithWhite(sHex) {
  if (!isHex(sHex)) return 0
  return Math.round((1.05 / (lum(sHex) + 0.05)) * 100) / 100
}

export function applyAppearance(vAp) {
  const sTheme = vAp?.Theme === 'dark' ? 'dark' : sDEFAULT_THEME
  const sAccent = isHex(vAp?.Accent) && contrastWithWhite(vAp.Accent) >= nMIN_CONTRAST ? vAp.Accent : sDEFAULT_ACCENT
  const vRoot = document.documentElement
  vRoot.classList.add('theme-switching')
  vRoot.dataset.theme = sTheme
  vRoot.style.setProperty('--c-accent', sAccent)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sTheme === 'dark' ? '#0b1120' : '#ffffff')
  window.requestAnimationFrame(() => vRoot.classList.remove('theme-switching'))
  try {
    window.localStorage.setItem(sKEY, JSON.stringify({ Theme: sTheme, Accent: sAccent }))
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
  window.dispatchEvent(new CustomEvent('myf:theme', { detail: sTheme }))
}

export function readSavedAppearance() {
  try {
    return JSON.parse(window.localStorage.getItem(sKEY) || 'null')
  } catch {
    return null
  }
}

export const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
export const currentAccent = () => getComputedStyle(document.documentElement).getPropertyValue('--c-accent').trim() || sDEFAULT_ACCENT

// nilai token CSS (untuk grafik Recharts yang butuh warna nyata)
export const cssVar = (sName) => getComputedStyle(document.documentElement).getPropertyValue(sName).trim()
