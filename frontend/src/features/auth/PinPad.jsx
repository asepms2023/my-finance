// =========================
// INPUT PIN 6 DIGIT: kotak + keypad (HP) + ketik langsung (laptop)
// onComplete(sPin) dipanggil saat 6 digit terisi. sLeftKey: label tombol kiri bawah (opsional).
// =========================
import { useEffect, useRef, useState } from 'react'
import { t } from '../../i18n/index.js'

export default function PinPad({ onComplete, bBusy = false, nResetKey = 0, sLeftKey, onLeftKey, bMask = true }) {
  const [sPin, setPin] = useState('')
  const vInput = useRef(null)
  const [nLastKey, setLastKey] = useState(nResetKey)

  // reset kotak saat parent meminta (PIN salah, ganti langkah)
  if (nLastKey !== nResetKey) {
    setLastKey(nResetKey)
    setPin('')
  }

  useEffect(() => {
    vInput.current?.focus({ preventScroll: true })
  }, [nResetKey])

  function push(s) {
    if (bBusy) return
    const sNext = (sPin + s).replace(/\D/g, '').slice(0, 6)
    setPin(sNext)
    if (sNext.length === 6) onComplete(sNext)
  }
  function back() {
    if (!bBusy) setPin((s) => s.slice(0, -1))
  }

  return (
    <div>
      {/* input tersembunyi: keyboard laptop + autofill angka di HP */}
      <input
        ref={vInput}
        value={sPin}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label={t('enterPin6')}
        maxLength={6}
        onChange={(e) => {
          const s = e.target.value.replace(/\D/g, '').slice(0, 6)
          setPin(s)
          if (s.length === 6 && !bBusy) onComplete(s)
        }}
        className="sr-only"
      />
      <button type="button" onClick={() => vInput.current?.focus()} className="flex w-full justify-center gap-2" aria-hidden="true" tabIndex={-1}>
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={`grid h-12 w-10 place-items-center rounded-xl border-[1.5px] bg-panel text-xl font-semibold ${
              i < sPin.length ? 'border-accent text-link' : i === sPin.length ? 'border-accent/50' : 'border-line'
            }`}
          >
            {i < sPin.length ? (bMask ? '•' : sPin[i]) : ''}
          </span>
        ))}
      </button>
      <div className="mt-5 grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((s) => (
          <Key key={s} onClick={() => push(s)}>{s}</Key>
        ))}
        {sLeftKey ? <Key onClick={onLeftKey} bSmall>{sLeftKey}</Key> : <span />}
        <Key onClick={() => push('0')}>0</Key>
        <Key onClick={back} aria-label={t('deleteDigit')}>⌫</Key>
      </div>
    </div>
  )
}

function Key({ children, bSmall, ...vProps }) {
  return (
    <button
      type="button"
      {...vProps}
      className={`h-14 cursor-pointer rounded-2xl bg-sunken font-semibold text-ink transition active:scale-95 active:bg-accent-soft ${
        bSmall ? 'text-sm text-link' : 'text-2xl'
      }`}
    >
      {children}
    </button>
  )
}
