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
  const vHeaders = { 'X-MYF-Client': 'web' }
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
    throw new ApiError('Cannot reach server. Check your connection.', 0, null)
  }

  let vJson = null
  try {
    vJson = await vResponse.json()
  } catch {
    throw new ApiError(`Unexpected server response (${vResponse.status})`, vResponse.status, null)
  }

  if (vResponse.status === 401 && !bSkipAuthRedirect) {
    vHooks.onUnauthorized?.(vJson?.Message)
  }
  if (!vResponse.ok || vJson?.Status !== 1) {
    throw new ApiError(vJson?.Message || 'Request failed', vResponse.status, vJson?.Data ?? null)
  }
  vHooks.onSuccess?.()
  return vJson.Data
}
