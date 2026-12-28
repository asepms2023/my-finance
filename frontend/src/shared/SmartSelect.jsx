// =========================
// PILIHAN YANG BISA DIKETIK (combobox)
// <SmartSelect> dipakai persis seperti <select> (value, onChange(e) dengan e.target.value, isi <option>/<optgroup>).
// - Pilihan > nMIN (8): kotak bisa diketik untuk menyaring (huruf besar/kecil & aksen diabaikan),
//   kelompok (optgroup) tetap tampil, ↑ ↓ Enter Esc di laptop.
// - Pilihan sedikit: <select> biasa (di HP pemilih bawaan HP lebih cepat).
// - <option value="" disabled> = teks petunjuk (mis. "Pilih…"), tidak bisa dipilih.
// =========================
import { Children, isValidElement, useEffect, useId, useMemo, useRef, useState } from 'react'
import { t } from '../i18n/index.js'

const nMIN = 8
const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf(node.props.children)
  return ''
}

// <option>/<optgroup> (boleh bersarang dalam array / fragment) -> [{ sValue, sLabel, sGroup, bDisabled }]
function readOptions(children, sGroup = '') {
  const aOut = []
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return
    if (c.type === 'option') {
      aOut.push({ sValue: String(c.props.value ?? textOf(c.props.children)), sLabel: textOf(c.props.children), sGroup, bDisabled: Boolean(c.props.disabled) })
    } else if (c.type === 'optgroup') {
      aOut.push(...readOptions(c.props.children, c.props.label || ''))
    } else if (c.props?.children) {
      aOut.push(...readOptions(c.props.children, sGroup))
    }
  })
  return aOut
}

function Mark({ sText, sQuery }) {
  if (!sQuery) return sText
  const i = norm(sText).indexOf(norm(sQuery))
  if (i < 0) return sText
  return (
    <>
      {sText.slice(0, i)}
      <b className="font-semibold">{sText.slice(i, i + sQuery.length)}</b>
      {sText.slice(i + sQuery.length)}
    </>
  )
}

export default function SmartSelect({ value, onChange, children, className = '', disabled, name, id, required, 'aria-label': sAria, ...rest }) {
  const aAll = useMemo(() => readOptions(children), [children])
  const aPick = aAll.filter((o) => !o.bDisabled)
  if (aPick.length <= nMIN) {
    return (
      <select value={value} onChange={onChange} className={className} disabled={disabled} name={name} id={id} required={required} aria-label={sAria} {...rest}>
        {children}
      </select>
    )
  }
  return <Combo aAll={aAll} value={value} onChange={onChange} className={className} disabled={disabled} name={name} id={id} sAria={sAria} />
}

function Combo({ aAll, value, onChange, className, disabled, name, id, sAria }) {
  const sValue = String(value ?? '')
  const vSel = aAll.find((o) => o.sValue === sValue && !o.bDisabled)
  const sHint = aAll.find((o) => o.bDisabled && o.sValue === '')?.sLabel || t('choose')
  const [bOpen, setOpen] = useState(false)
  const [sQuery, setQuery] = useState('')
  const [nHi, setHi] = useState(0)
  const refWrap = useRef(null)
  const refInput = useRef(null)
  const refList = useRef(null)
  const sListId = useId()
  const refPicked = useRef(0) // waktu terakhir memilih: klik lanjutan (mis. dari <label>) tidak membuka daftar lagi

  const aShown = aAll.filter((o) => !o.bDisabled && (!sQuery || norm(o.sLabel).includes(norm(sQuery))))

  useEffect(() => {
    if (!bOpen) return undefined
    const onDown = (e) => !refWrap.current?.contains(e.target) && close()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
    }
  }, [bOpen])

  // pilihan yang disorot selalu terlihat saat ↑ ↓
  useEffect(() => {
    refList.current?.querySelector(`[data-i="${nHi}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [nHi])

  function openList() {
    if (disabled || bOpen || Date.now() - refPicked.current < 400) return
    setQuery('')
    const i = aAll.filter((o) => !o.bDisabled).findIndex((o) => o.sValue === sValue)
    setHi(Math.max(0, i))
    setOpen(true)
    // HP: kotak dinaikkan supaya daftar tidak tertutup keyboard
    if (window.innerWidth < 640) setTimeout(() => refInput.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300)
  }
  function close() {
    setOpen(false)
    setQuery('')
  }
  function pick(o) {
    refPicked.current = Date.now()
    onChange?.({ target: { value: o.sValue, name }, currentTarget: { value: o.sValue, name } })
    close()
    refInput.current?.blur()
  }
  function onKey(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!bOpen) openList()
      else setHi((n) => Math.min(aShown.length - 1, n + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHi((n) => Math.max(0, n - 1))
    } else if (e.key === 'Enter') {
      if (bOpen) {
        e.preventDefault()
        if (aShown[nHi]) pick(aShown[nHi])
      }
    } else if (e.key === 'Escape') {
      if (bOpen) {
        e.stopPropagation()
        close()
      }
    } else if (e.key === 'Tab') {
      close()
    }
  }

  return (
    <div ref={refWrap} className="relative">
      <div
        className={`flex items-center gap-1 ${className} ${disabled ? 'opacity-60' : ''}`}
        onClick={(e) => {
          e.preventDefault()
          if (Date.now() - refPicked.current < 400) return
          openList()
          refInput.current?.focus()
        }}
      >
        <input
          ref={refInput}
          id={id}
          role="combobox"
          aria-expanded={bOpen}
          aria-controls={sListId}
          aria-autocomplete="list"
          aria-label={sAria}
          autoComplete="off"
          disabled={disabled}
          value={bOpen ? sQuery : vSel?.sLabel || ''}
          placeholder={bOpen ? vSel?.sLabel || t('typeToSearch') : sHint}
          onFocus={openList}
          onChange={(e) => (setQuery(e.target.value), setHi(0), bOpen || setOpen(true))}
          onKeyDown={onKey}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint"
        />
        <svg viewBox="0 0 16 16" aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted transition-transform ${bOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </div>
      {bOpen && (
        <ul ref={refList} id={sListId} role="listbox" className="absolute top-full right-0 left-0 z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-panel py-1 text-sm shadow-lg">
          {aShown.map((o, i) => {
            const bHead = o.sGroup && o.sGroup !== aShown[i - 1]?.sGroup
            return [
              bHead && (
                <li key={`g-${o.sGroup}-${i}`} role="presentation" className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-faint uppercase">
                  {o.sGroup}
                </li>
              ),
              <li
                key={`${o.sGroup}-${o.sValue}`}
                data-i={i}
                role="option"
                aria-selected={o.sValue === sValue}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  // cegah <label> pembungkus meneruskan klik ke kotak (yang membuka daftar lagi & tampak belum terpilih)
                  e.preventDefault()
                  e.stopPropagation()
                  pick(o)
                }}
                onPointerMove={(e) => e.pointerType === 'mouse' && setHi(i)}
                className={`cursor-pointer px-3 py-2 ${i === nHi ? 'bg-accent-soft text-link' : 'text-body'} ${o.sValue === sValue ? 'font-semibold' : ''}`}
              >
                <Mark sText={o.sLabel} sQuery={sQuery} />
              </li>,
            ]
          })}
          {aShown.length === 0 && <li className="px-3 py-2 text-muted">{t('noMatch')}</li>}
        </ul>
      )}
    </div>
  )
}
