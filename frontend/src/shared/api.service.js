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

export async function apiFetch(sPath, { sMethod = 'GET', vBody } = {}) {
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

  if (!vResponse.ok || vJson?.Status !== 1) {
    throw new ApiError(vJson?.Message || 'Request failed', vResponse.status, vJson?.Data ?? null)
  }
  return vJson.Data
}
