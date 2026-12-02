// Input standar (font 16px agar iOS tidak auto-zoom).
// type="password" otomatis mendapat tombol tampilkan/sembunyikan (HP tidak punya tombol bawaan browser).
import { useState } from 'react'

const sINPUT =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:bg-slate-100'

function EyeIcon({ bOpen }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {!bOpen && <path d="M4 4l16 16" />}
    </svg>
  )
}

export default function FormField({ sLabel, sHint, type, ...vProps }) {
  const [bShow, setShow] = useState(false)
  const bPassword = type === 'password'
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{sLabel}</span>
      {bPassword ? (
        <span className="relative block">
          <input {...vProps} type={bShow ? 'text' : 'password'} className={`${sINPUT} pr-11 [&::-ms-reveal]:hidden`} />
          <button
            type="button"
            onClick={() => setShow((b) => !b)}
            aria-label={bShow ? 'Hide password' : 'Show password'}
            title={bShow ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 mt-1 flex w-11 items-center justify-center text-slate-500 hover:text-primary"
          >
            <EyeIcon bOpen={bShow} />
          </button>
        </span>
      ) : (
        <input {...vProps} type={type} className={sINPUT} />
      )}
      {sHint && <span className="mt-1 block text-xs text-slate-500">{sHint}</span>}
    </label>
  )
}
