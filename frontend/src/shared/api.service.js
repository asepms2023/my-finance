import { sLANG, t } from '../i18n/index.js'
// =========================
// API CLIENT
// Semua request ke "/api/..." (alamat yang sama dengan frontend).
// - Laptop : diteruskan Vite ke backend lokal (vite.config.js)
// - Vercel : diteruskan ke backend lewat rewrite (vercel.json)
// Cookie sesi (httpOnly) ikut terkirim otomatis.
// =========================

export class ApiError extends Error {
  constructor(sMessage, nHttp, aData) {
    super(sMessage)
    this.nHttp = nHttp
    this.aData = aData
  }
}

// Dipanggil AuthContext: catat waktu request terakhir & tangani sesi habis (401)
const vHooks = { onSuccess: null, onUnauthorized: null }
export function setApiHooks({ onSuccess, onUnauthorized }) {
  vHooks.onSuccess = onSuccess
  vHooks.onUnauthorized = onUnauthorized
}

export async function apiFetch(sPath, { sMethod = 'GET', vBody, bSkipAuthRedirect = false } = {}) {
  const vHeaders = { 'X-MYF-Client': 'web', 'X-MYF-Lang': sLANG } // pesan dari server mengikuti bahasa tampilan
  if (vBody !== undefined) vHeaders['Content-Type'] = 'application/json'

  let vResponse
  try {
    vResponse = await fetch(`/api${sPath}`, {
      method: sMethod,
      headers: vHeaders,
      body: vBody !== undefined ? JSON.stringify(vBody) : undefined,
      credentials: 'include',
    })
  } catch {
    throw new ApiError(t('cannotReachServerCheckYour'), 0, null)
  }

  let vJson = null
  try {
    vJson = await vResponse.json()
  } catch {
    throw new ApiError(t('unexpectedServerResponseStatus', { status: vResponse.status }), vResponse.status, null)
  }

  if (vResponse.status === 401 && !bSkipAuthRedirect) {
    vHooks.onUnauthorized?.(vJson?.Message)
  }
  if (!vResponse.ok || vJson?.Status !== 1) {
    throw new ApiError(vJson?.Message || t('requestFailed'), vResponse.status, vJson?.Data ?? null)
  }
  vHooks.onSuccess?.()
  return vJson.Data
}

// Unduh file (mis. Excel). Error dari server tetap berupa JSON {Status, Message}.
export async function apiDownload(sPath, sFallbackName = 'download') {
  let vResponse
  try {
    vResponse = await fetch(`/api${sPath}`, { headers: { 'X-MYF-Client': 'web' }, credentials: 'include' })
  } catch {
    throw new ApiError(t('cannotReachServerCheckYour'), 0, null)
  }
  const sType = vResponse.headers.get('Content-Type') || ''
  if (!vResponse.ok || sType.includes('application/json')) {
    let vJson = null
    try {
      vJson = await vResponse.json()
    } catch {
      /* bukan JSON */
    }
    if (vResponse.status === 401) vHooks.onUnauthorized?.(vJson?.Message)
    throw new ApiError(vJson?.Message || t('downloadFailedStatus', { status: vResponse.status }), vResponse.status, null)
  }
  const sDisp = vResponse.headers.get('Content-Disposition') || ''
  const sName = /filename="?([^";]+)"?/.exec(sDisp)?.[1] || sFallbackName
  const vUrl = URL.createObjectURL(await vResponse.blob())
  const vLink = document.createElement('a')
  vLink.href = vUrl
  vLink.download = sName
  document.body.appendChild(vLink)
  vLink.click()
  vLink.remove()
  setTimeout(() => URL.revokeObjectURL(vUrl), 1000)
  vHooks.onSuccess?.()
  return sName
}
