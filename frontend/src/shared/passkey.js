// =========================
// SIDIK JARI / FACE ID / WINDOWS HELLO (WebAuthn passkey)
// - bioAvailable(): perangkat punya pembuka kunci bawaan (sensor sidik jari, wajah, atau kunci layar Windows/Mac)
// - bioRegister(): aktifkan di perangkat ini (wajib PIN, diperiksa server)
// - bioSignIn(): masuk; mengembalikan data user (sama seperti login PIN)
// Data sidik jari TIDAK pernah keluar dari perangkat; yang dikirim hanya tanda tangan digital.
// Pengaturan "kunci otomatis" disimpan per perangkat di localStorage.
// =========================
import { apiFetch } from './api.service.js'

const sLOCK_KEY = 'myf.autolock' // menit; 'off' = mati

function b64ToBuf(s) {
  const sB64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(sB64)
  const a = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i)
  return a.buffer
}

function bufToB64(vBuf) {
  const a = new Uint8Array(vBuf)
  let s = ''
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function bioAvailable() {
  try {
    if (!window.isSecureContext || !window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) return false
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

// Safari (iPhone/iPad/Mac) hanya mengizinkan Face ID / Touch ID setelah pengguna mengetuk tombol
export function bioNeedsTap() {
  const s = navigator.userAgent || ''
  return /iPhone|iPad|iPod/.test(s) || (/Safari\//.test(s) && !/Chrome|CriOS|Edg|Android/.test(s))
}

// Label tombol sesuai perangkat
export function bioKind() {
  const s = navigator.userAgent || ''
  if (/iPhone|iPad|iPod/.test(s)) return 'face'
  if (/Windows/.test(s)) return 'windows'
  return 'finger'
}

export async function bioRegister(sPin) {
  const vOpts = await apiFetch('/auth/passkey/register-options', { sMethod: 'POST', vBody: { pin: sPin } })
  const vPub = {
    ...vOpts,
    challenge: b64ToBuf(vOpts.challenge),
    user: { ...vOpts.user, id: b64ToBuf(vOpts.user.id) },
    excludeCredentials: (vOpts.excludeCredentials || []).map((c) => ({ ...c, id: b64ToBuf(c.id) })),
  }
  const vCred = await navigator.credentials.create({ publicKey: vPub })
  const vRes = vCred.response
  const credential = {
    id: vCred.id,
    rawId: bufToB64(vCred.rawId),
    type: vCred.type,
    authenticatorAttachment: vCred.authenticatorAttachment || 'platform',
    clientExtensionResults: vCred.getClientExtensionResults?.() || {},
    response: {
      clientDataJSON: bufToB64(vRes.clientDataJSON),
      attestationObject: bufToB64(vRes.attestationObject),
      transports: vRes.getTransports?.() || ['internal'],
    },
  }
  await apiFetch('/auth/passkey/register', { sMethod: 'POST', vBody: { credential } })
  // pertama kali aktif: kunci otomatis 5 menit (gaya m-banking), bila belum pernah diatur
  if (localStorage.getItem(sLOCK_KEY) === null) localStorage.setItem(sLOCK_KEY, '5')
}

export async function bioSignIn() {
  const vOpts = await apiFetch('/auth/passkey/login-options', { sMethod: 'POST', bSkipAuthRedirect: true })
  const vPub = {
    ...vOpts,
    challenge: b64ToBuf(vOpts.challenge),
    allowCredentials: (vOpts.allowCredentials || []).map((c) => ({ ...c, id: b64ToBuf(c.id) })),
  }
  const vCred = await navigator.credentials.get({ publicKey: vPub })
  const vRes = vCred.response
  const credential = {
    id: vCred.id,
    rawId: bufToB64(vCred.rawId),
    type: vCred.type,
    authenticatorAttachment: vCred.authenticatorAttachment || 'platform',
    clientExtensionResults: vCred.getClientExtensionResults?.() || {},
    response: {
      clientDataJSON: bufToB64(vRes.clientDataJSON),
      authenticatorData: bufToB64(vRes.authenticatorData),
      signature: bufToB64(vRes.signature),
      userHandle: vRes.userHandle ? bufToB64(vRes.userHandle) : null,
    },
  }
  return apiFetch('/auth/passkey/login', { sMethod: 'POST', vBody: { credential }, bSkipAuthRedirect: true })
}

// Pengguna membatalkan jendela sidik jari (bukan kesalahan yang perlu ditampilkan merah)
export function bioCancelled(vErr) {
  return vErr?.name === 'NotAllowedError' || vErr?.name === 'AbortError'
}

// ---------- kunci otomatis (per perangkat) ----------
export const aLOCK_CHOICES = ['off', '0', '1', '5', '15', '60']

export function getAutoLock() {
  return localStorage.getItem(sLOCK_KEY) ?? 'off'
}

export function setAutoLock(s) {
  localStorage.setItem(sLOCK_KEY, s)
}

// ---------- status terbuka (per tab/sesi aplikasi) ----------
const sUNLOCKED = 'myf.lock:ok'

export function markUnlocked() {
  try {
    sessionStorage.setItem(sUNLOCKED, '1')
  } catch {
    /* mode privat */
  }
}

export function isUnlocked() {
  try {
    return sessionStorage.getItem(sUNLOCKED) === '1'
  } catch {
    return true
  }
}

export function clearUnlocked() {
  try {
    sessionStorage.removeItem(sUNLOCKED)
  } catch {
    /* mode privat */
  }
}
