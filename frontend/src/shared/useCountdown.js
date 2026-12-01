// Hitung mundur dalam detik (untuk lock login, masa berlaku OTP, cooldown kirim ulang)
import { useEffect, useState } from 'react'

export default function useCountdown() {
  const [nSeconds, setSeconds] = useState(0)
  useEffect(() => {
    if (nSeconds <= 0) return undefined
    const iTimer = setTimeout(() => setSeconds((n) => n - 1), 1000)
    return () => clearTimeout(iTimer)
  }, [nSeconds])
  return [nSeconds, setSeconds]
}

export function formatMmSs(nSeconds) {
  const nM = Math.floor(nSeconds / 60)
  const nS = nSeconds % 60
  return `${nM}:${String(nS).padStart(2, '0')}`
}
