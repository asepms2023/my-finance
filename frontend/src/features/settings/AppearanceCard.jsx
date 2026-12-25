// =========================
// TAMPILAN SAYA: tema terang / gelap + warna aksen (tersimpan per pengguna, ikut ke semua perangkat)
// - Warna aksen dipakai untuk tombol bertulisan putih dan tautan, jadi kontras dengan putih wajib >= 4.5 : 1.
//   Bila kurang, muncul peringatan dan Save tidak bisa ditekan.
// - Warna status (merah / kuning / hijau) tidak bisa diubah: artinya harus sama untuk semua orang.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import Icon from '../../shared/Icon.jsx'
import { applyAppearance, contrastWithWhite, currentAccent, currentTheme, isHex, nMIN_CONTRAST, sDEFAULT_ACCENT } from '../../shared/theme.js'
import { useToast } from '../../shared/Toast.jsx'

const aRGB = [
  ['r', 'Red', '#f1d4d4', '#dc2626'],
  ['g', 'Green', '#d4eadb', '#16a34a'],
  ['b', 'Blue', '#d6e2f3', '#2563eb'],
]

export default function AppearanceCard() {
  const toast = useToast()
  const [vSaved, setSaved] = useState(null)
  const [aPresets, setPresets] = useState([])
  const [sTheme, setTheme] = useState(currentTheme())
  const [sAccent, setAccent] = useState(currentAccent())
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)

  useEffect(() => {
    apiFetch('/settings/appearance')
      .then((d) => {
        setSaved({ Theme: d.Theme, Accent: d.Accent })
        setTheme(d.Theme)
        setAccent(d.Accent)
        setPresets(d.Presets)
      })
      .catch((e) => setError(e.message))
  }, [])

  const bHex = isHex(sAccent)
  // geser & angka ikut HEX; saat HEX belum lengkap diketik, pakai warna tersimpan
  const sBase = bHex ? sAccent : vSaved?.Accent || sDEFAULT_ACCENT
  const aVal = [1, 3, 5].map((k) => parseInt(sBase.slice(k, k + 2), 16))
  function setChannel(i, v) {
    const n = Math.max(0, Math.min(255, Math.round(Number(v) || 0)))
    const a = [...aVal]
    a[i] = n
    setAccent(`#${a.map((x) => x.toString(16).padStart(2, '0')).join('')}`)
  }
  const nRatio = contrastWithWhite(sAccent)
  const bValid = bHex && nRatio >= nMIN_CONTRAST
  const bDirty = vSaved && (vSaved.Theme !== sTheme || vSaved.Accent.toLowerCase() !== sAccent.toLowerCase())

  // pratinjau langsung; dikembalikan bila tidak disimpan
  useEffect(() => {
    if (vSaved && bValid) applyAppearance({ Theme: sTheme, Accent: sAccent })
  }, [sTheme, sAccent, bValid, vSaved])
  useEffect(() => () => vSaved && applyAppearance(vSaved), [vSaved])

  async function save() {
    setBusy(true)
    setError('')
    try {
      const d = await apiFetch('/settings/appearance', { sMethod: 'PUT', vBody: { theme: sTheme, accent: sAccent } })
      setSaved({ Theme: d.Theme, Accent: d.Accent })
      toast.success('Appearance saved')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!vSaved) return sError ? <Notice>{sError}</Notice> : <p className="text-sm text-muted">Loading…</p>

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-semibold text-body">Theme</p>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          {[
            ['light', 'Light', 'sun'],
            ['dark', 'Dark', 'moon'],
          ].map(([k, s, sIcon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTheme(k)}
              aria-pressed={sTheme === k}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${sTheme === k ? 'border-accent bg-accent-soft text-ink' : 'border-line text-muted hover:bg-sunken'}`}
            >
              <Icon sName={sIcon} />
              {s}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold text-body">Accent colour</p>
        <p className="mb-3 text-xs text-muted">Only for you. Used for buttons, links and the active menu.</p>
        <div className="mb-4 flex items-center gap-3 rounded-xl px-4 py-3" style={{ background: bHex ? `color-mix(in oklab, ${sAccent} 12%, var(--c-panel))` : undefined }}>
          <span className="inline-flex h-7 items-center rounded-lg px-2.5 text-xs font-bold text-white" style={{ background: bHex ? sAccent : 'var(--c-faint)' }}>
            MYF
          </span>
          <b className="text-sm text-ink">myfinaa</b>
          <span className="ml-auto text-sm font-semibold" style={{ color: bHex ? sAccent : undefined }}>
            Link text
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {aPresets.map((p) => {
            const bOn = sAccent.toLowerCase() === p.Hex
            return (
              <button
                key={p.Hex}
                type="button"
                onClick={() => setAccent(p.Hex)}
                title={p.Name}
                aria-label={p.Name}
                aria-pressed={bOn}
                className={`grid h-9 w-9 place-items-center rounded-full text-white ring-offset-2 ring-offset-panel ${bOn ? 'ring-2 ring-ink' : ''}`}
                style={{ background: p.Hex }}
              >
                {bOn && <Icon sName="check" className="h-4 w-4" />}
              </button>
            )
          })}
        </div>

        <div className="mt-4 space-y-3">
          {aRGB.map(([sKey, sLabel, sFrom, sTo], i) => (
            <div key={sKey} className="grid grid-cols-[3.5rem_1fr_4.5rem] items-center gap-3">
              <label htmlFor={`rgb-${sKey}`} className="text-sm text-body">
                {sLabel}
              </label>
              <input
                id={`rgb-${sKey}`}
                type="range"
                min="0"
                max="255"
                value={aVal[i]}
                onChange={(e) => setChannel(i, e.target.value)}
                className="rgb-range"
                style={{ '--track': `linear-gradient(90deg, ${sFrom}, ${sTo})`, '--thumb': sTo }}
              />
              <input
                type="number"
                min="0"
                max="255"
                inputMode="numeric"
                value={aVal[i]}
                onChange={(e) => setChannel(i, e.target.value)}
                aria-label={`${sLabel} value`}
                className="w-full rounded-lg border border-line-strong px-2 py-1.5 text-right text-sm"
              />
            </div>
          ))}
          <div className="grid grid-cols-[3.5rem_1fr_4.5rem] items-center gap-3">
            <label htmlFor="rgb-hex" className="text-sm text-body">
              HEX
            </label>
            <input
              id="rgb-hex"
              value={sAccent.toUpperCase()}
              onChange={(e) => setAccent(e.target.value.trim())}
              maxLength={7}
              className="w-32 rounded-lg border border-line-strong px-2 py-1.5 font-mono text-sm"
            />
          </div>
        </div>

        <div className="mt-3">
          {bHex && (
            <span className={`pill ${bValid ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
              Contrast {nRatio.toLocaleString('en-US', { maximumFractionDigits: 2 })} : 1 {bValid ? '· easy to read' : `· needs ${nMIN_CONTRAST} : 1`}
            </span>
          )}
        </div>
        {!bHex && <Notice>Colour code must look like #047857.</Notice>}
        {bHex && !bValid && (
          <div className="mt-2">
            <Notice>White text on this colour is hard to read. Choose a darker colour; Save stays off until the contrast is at least {nMIN_CONTRAST} : 1.</Notice>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">Red, amber and green always mean the same thing (over / warning / OK), so they cannot be changed.</p>
      </div>

      <Notice>{sError}</Notice>
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={!bDirty || !bValid || bBusy} className="btn btn-primary">
          {bBusy ? 'Please wait…' : 'Save'}
        </button>
        {bDirty && (
          <button type="button" onClick={() => (setTheme(vSaved.Theme), setAccent(vSaved.Accent))} className="btn">
            Undo changes
          </button>
        )}
      </div>
    </div>
  )
}
