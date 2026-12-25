// Input standar (font 16px agar iOS tidak auto-zoom).
// type="password" otomatis mendapat tombol tampilkan/sembunyikan (HP tidak punya tombol bawaan browser).
import { useState } from 'react'
import Icon from './Icon.jsx'
import { t } from '../i18n/index.js'

const sINPUT =
  'input mt-1 w-full'

const EyeIcon = ({ bOpen }) => <Icon sName={bOpen ? 'eye' : 'eye-off'} className="h-5 w-5" />

export default function FormField({ sLabel, sHint, type, ...vProps }) {
  const [bShow, setShow] = useState(false)
  const bPassword = type === 'password'
  return (
    <label className="block">
      <span className="text-sm font-medium text-body">{sLabel}</span>
      {bPassword ? (
        <span className="relative block">
          <input {...vProps} type={bShow ? 'text' : 'password'} className={`${sINPUT} pr-11 [&::-ms-reveal]:hidden`} />
          <button
            type="button"
            onClick={() => setShow((b) => !b)}
            aria-label={bShow ? t('hidePassword') : t('showPassword')}
            title={bShow ? t('hidePassword') : t('showPassword')}
            className="absolute inset-y-0 right-0 mt-1 flex w-11 items-center justify-center text-muted hover:text-heading"
          >
            <EyeIcon bOpen={bShow} />
          </button>
        </span>
      ) : (
        <input {...vProps} type={type} className={sINPUT} />
      )}
      {sHint && <span className="mt-1 block text-xs text-muted">{sHint}</span>}
    </label>
  )
}
