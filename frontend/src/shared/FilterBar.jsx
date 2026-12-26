// =========================
// STANDAR FILTER DAFTAR (dipakai Income & Expense, Transfers, Installments, dll.)
// Cari + tombol Filter (panel: centang per field beserta jumlahnya, rentang tanggal) + Urutkan + chip filter aktif.
// Laptop: satu tombol per field (Kategori ▾, Dompet ▾, Tanggal ▾) sebaris seperti filter lama; centang langsung berlaku.
// HP: satu tombol Filter -> panel dari bawah layar (Sheet), pilihan berupa tombol besar + Terapkan.
// aSelects: [{ sKey, sLabel, aValue: [..], onChange(aBaru), aOptions: [[nilai, label, jumlah?], ...] }]
// aDates:   [{ sKey, sLabel, sValue, onChange, sMin, sMax }]
// vSort:    { sValue, onChange, aOptions: [[kunci, label], ...] }  (opsional)
// Filter berjalan di browser atas data yang sudah dimuat. Fungsi bantu: filterUtils.js (inSel, countOptions).
// =========================
import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/index.js'
import Icon from './Icon.jsx'
import Sheet from './Sheet.jsx'

const sINPUT = 'input input-sm'
const isPhone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches

function Panel({ aSelects, aDates, vDraft, setDraft, bPhone }) {
  const toggle = (sKey, v) =>
    setDraft((d) => {
      const a = d[sKey] || []
      return { ...d, [sKey]: a.includes(v) ? a.filter((x) => x !== v) : [...a, v] }
    })
  return (
    <div className="space-y-4">
      {aSelects.map((s) => (
        <div key={s.sKey}>
          <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{s.sLabel}</p>
          {bPhone ? (
            <div className="flex flex-wrap gap-1.5">
              {s.aOptions.map(([v, sLabel, n]) => {
                const bOn = (vDraft[s.sKey] || []).includes(v)
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={bOn}
                    onClick={() => toggle(s.sKey, v)}
                    className={`min-h-10 rounded-full border px-3 text-sm ${bOn ? 'sel' : 'border-line-strong text-body'}`}
                  >
                    {sLabel}
                    {n != null && <span className="ml-1 text-xs opacity-70">· {n}</span>}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="max-h-48 space-y-0.5 overflow-y-auto">
              {s.aOptions.map(([v, sLabel, n]) => (
                <label key={v} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-sunken">
                  <input type="checkbox" checked={(vDraft[s.sKey] || []).includes(v)} onChange={() => toggle(s.sKey, v)} className="h-4 w-4" />
                  <span className="min-w-0 flex-1 truncate">{sLabel}</span>
                  {n != null && <span className="text-xs text-muted tabular-nums">{n}</span>}
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      {aDates.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{t('dateRange')}</p>
          <div className="flex flex-wrap gap-2">
            {aDates.map((d) => (
              <label key={d.sKey} className="flex items-center gap-1.5 text-sm text-muted">
                <span className="text-xs">{d.sLabel}</span>
                <input
                  type="date"
                  value={vDraft[d.sKey] || ''}
                  min={d.sMin}
                  max={d.sMax}
                  onChange={(e) => setDraft((x) => ({ ...x, [d.sKey]: e.target.value }))}
                  className={sINPUT}
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ===== Laptop: dropdown per field =====
function useOutside(bOpen, setOpen) {
  const ref = useRef(null)
  useEffect(() => {
    if (!bOpen) return undefined
    const fnDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    const fnKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', fnDown)
    window.addEventListener('keydown', fnKey)
    return () => (document.removeEventListener('mousedown', fnDown), window.removeEventListener('keydown', fnKey))
  }, [bOpen, setOpen])
  return ref
}

function SelectDrop({ s }) {
  const [bOpen, setOpen] = useState(false)
  const ref = useOutside(bOpen, setOpen)
  const aVal = s.aValue || []
  const vLab = Object.fromEntries(s.aOptions.map(([v, l]) => [v, l]))
  const sShow = aVal.length === 0 ? s.sLabel : aVal.length === 1 ? `${s.sLabel}: ${vLab[aVal[0]] ?? aVal[0]}` : `${s.sLabel} (${aVal.length})`
  const toggle = (v) => s.onChange(aVal.includes(v) ? aVal.filter((x) => x !== v) : [...aVal, v])
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!bOpen)} aria-expanded={bOpen} className={`btn btn-sm max-w-56 ${aVal.length ? 'sel' : ''}`}>
        <span className="truncate">{sShow}</span>
        <span className="text-[10px] opacity-60">▾</span>
      </button>
      {bOpen && (
        <div className="absolute left-0 z-40 mt-1.5 w-64 rounded-xl border border-line-strong bg-panel p-2 text-left shadow-xl">
          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            {s.aOptions.map(([v, sLabel, n]) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-sunken">
                <input type="checkbox" checked={aVal.includes(v)} onChange={() => toggle(v)} className="h-4 w-4" />
                <span className="min-w-0 flex-1 truncate">{sLabel}</span>
                {n != null && <span className="text-xs text-muted tabular-nums">{n}</span>}
              </label>
            ))}
          </div>
          {aVal.length > 0 && (
            <button type="button" onClick={() => s.onChange([])} className="mt-1 w-full rounded-lg px-1.5 py-1 text-left text-xs font-semibold text-link hover:bg-sunken">
              {t('clear')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function DateDrop({ aDates }) {
  const [bOpen, setOpen] = useState(false)
  const ref = useOutside(bOpen, setOpen)
  const nOn = aDates.filter((d) => d.sValue).length
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!bOpen)} aria-expanded={bOpen} className={`btn btn-sm ${nOn ? 'sel' : ''}`}>
        {t('dateRange')}
        <span className="text-[10px] opacity-60">▾</span>
      </button>
      {bOpen && (
        <div className="absolute left-0 z-40 mt-1.5 space-y-2 rounded-xl border border-line-strong bg-panel p-3 text-left shadow-xl">
          {aDates.map((d) => (
            <label key={d.sKey} className="flex items-center justify-between gap-2 text-sm text-muted">
              <span className="text-xs">{d.sLabel}</span>
              <input type="date" value={d.sValue || ''} min={d.sMin} max={d.sMax} onChange={(e) => d.onChange(e.target.value)} className={sINPUT} />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export default function FilterBar({ sText, onText, aSelects = [], aDates = [], vSort, nShown, nTotal, sPlaceholder = t('search'), children }) {
  const [bOpen, setOpen] = useState(false)
  const [vDraft, setDraft] = useState({})
  const refBox = useRef(null)
  const bPhone = isPhone()
  const nActive = aSelects.filter((s) => s.aValue?.length).length + aDates.filter((d) => d.sValue).length
  const bAny = Boolean(sText) || nActive > 0

  function open() {
    const v = {}
    aSelects.forEach((s) => (v[s.sKey] = [...(s.aValue || [])]))
    aDates.forEach((d) => (v[d.sKey] = d.sValue || ''))
    setDraft(v)
    setOpen(true)
  }
  function apply() {
    aSelects.forEach((s) => s.onChange(vDraft[s.sKey] || []))
    aDates.forEach((d) => d.onChange(vDraft[d.sKey] || ''))
    setOpen(false)
  }
  const clearDraft = () => setDraft(Object.fromEntries([...aSelects.map((s) => [s.sKey, []]), ...aDates.map((d) => [d.sKey, ''])]))
  const clearAll = () => (onText(''), aSelects.forEach((s) => s.onChange([])), aDates.forEach((d) => d.onChange('')))

  const vFooter = (
    <div className="mt-4 flex justify-end gap-2 border-t border-line pt-3">
      <button type="button" onClick={clearDraft} className="btn btn-sm">
        {t('clear')}
      </button>
      <button type="button" onClick={apply} className="btn btn-primary btn-sm">
        {t('apply')}
      </button>
    </div>
  )
  const bHasPanel = aSelects.length > 0 || aDates.length > 0

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        <label className={`${sINPUT} flex min-w-0 flex-1 basis-44 items-center gap-2`}>
          <Icon sName="search" className="h-4 w-4 shrink-0 text-faint" />
          <input
            type="search"
            value={sText}
            onChange={(e) => onText(e.target.value)}
            placeholder={sPlaceholder}
            aria-label={t('search2')}
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        {bHasPanel && !bPhone && (
          <div className="flex flex-wrap gap-2">
            {aSelects.filter((x) => x.aOptions.length > 0).map((x) => (
              <SelectDrop key={x.sKey} s={x} />
            ))}
            {aDates.length > 0 && <DateDrop aDates={aDates} />}
          </div>
        )}
        {bHasPanel && bPhone && (
          <div ref={refBox} className="relative">
            <button type="button" onClick={() => (bOpen ? setOpen(false) : open())} aria-expanded={bOpen} className={`btn btn-sm ${nActive ? 'sel' : ''}`}>
              <Icon sName="filter" className="h-4 w-4" />
              {t('filter')}
              {nActive > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] leading-5 text-on-accent">{nActive}</span>}
            </button>
          </div>
        )}
        {vSort && (
          <select value={vSort.sValue} onChange={(e) => vSort.onChange(e.target.value)} aria-label={t('sortBy')} className={`${sINPUT} hidden text-body sm:block`}>
            {vSort.aOptions.map(([k, sLabel]) => (
              <option key={k} value={k}>
                {t('sortV1', { v1: sLabel })}
              </option>
            ))}
          </select>
        )}
      </div>

      {bOpen && bPhone && (
        <Sheet sTitle={t('filterAndSort')} onClose={() => setOpen(false)}>
          <Panel aSelects={aSelects} aDates={aDates} vDraft={vDraft} setDraft={setDraft} bPhone />
          {vSort && (
            <div className="mt-4">
              <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{t('sortBy')}</p>
              <div className="flex flex-wrap gap-1.5">
                {vSort.aOptions.map(([k, sLabel]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={vSort.sValue === k}
                    onClick={() => vSort.onChange(k)}
                    className={`min-h-10 rounded-full border px-3 text-sm ${vSort.sValue === k ? 'sel' : 'border-line-strong text-body'}`}
                  >
                    {sLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
          {vFooter}
        </Sheet>
      )}

      {bAny && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {aSelects
            .filter((s) => s.aValue?.length)
            .map((s) => {
              const vLab = Object.fromEntries(s.aOptions.map(([v, l]) => [v, l]))
              return (
                <button key={s.sKey} type="button" onClick={() => s.onChange([])} className="chip sel" title={t('removeFilter')}>
                  {s.sLabel}: {s.aValue.map((v) => vLab[v] ?? v).join(', ')} ✕
                </button>
              )
            })}
          {aDates
            .filter((d) => d.sValue)
            .map((d) => (
              <button key={d.sKey} type="button" onClick={() => d.onChange('')} className="chip sel" title={t('removeFilter')}>
                {d.sLabel}: {d.sValue} ✕
              </button>
            ))}
          <span className="text-muted">
            {t('showing')} <b>{nShown}</b> {t('of')} {nTotal}
          </span>
          {children}
          <button type="button" onClick={clearAll} className="ml-auto font-semibold text-link hover:underline">
            {t('clearFilters')}
          </button>
        </div>
      )}
    </div>
  )
}
