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
import { applyAppearance, contrastWithWhite, currentAccent, currentTheme, isHex, nMIN_CONTRAST } from '../../shared/theme.js'
import { useToast } from '../../shared/Toast.jsx'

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

  const nRatio = contrastWithWhite(sAccent)
  const bValid = isHex(sAccent) && nRatio >= nMIN_CONTRAST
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
        <p className="mb-2 text-sm font-semibold text-body">Accent colour</p>
        <div className="flex flex-wrap items-center gap-2">
          {aPresets.map((p) => (
            <button
              key={p.Hex}
              type="button"
              onClick={() => setAccent(p.Hex)}
              title={p.Name}
              aria-label={p.Name}
              aria-pressed={sAccent.toLowerCase() === p.Hex}
              className={`grid h-9 w-9 place-items-center rounded-full text-white ring-offset-2 ring-offset-panel ${sAccent.toLowerCase() === p.Hex ? 'ring-2 ring-ink' : ''}`}
              style={{ background: p.Hex }}
            >
              {sAccent.toLowerCase() === p.Hex && <Icon sName="check" className="h-4 w-4" />}
            </button>
          ))}
          <label className="ml-1 flex items-center gap-2 rounded-xl border border-line px-2 py-1.5 text-sm text-muted">
            <input type="color" value={isHex(sAccent) ? sAccent : '#047857'} onChange={(e) => setAccent(e.target.value)} className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Custom colour" />
            <input
              value={sAccent}
              onChange={(e) => setAccent(e.target.value.trim())}
              maxLength={7}
              className="w-24 rounded-md border border-line-strong px-2 py-1 font-mono text-sm uppercase"
              aria-label="Colour code"
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-semibold text-white" style={{ background: isHex(sAccent) ? sAccent : 'transparent' }}>
            Button
          </span>
          <span className="text-sm font-semibold" style={{ color: isHex(sAccent) ? sAccent : undefined }}>
            Link text
          </span>
          {isHex(sAccent) && (
            <span className={`pill ${bValid ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
              Contrast {nRatio.toLocaleString('en-US', { maximumFractionDigits: 2 })} : 1 {bValid ? '· easy to read' : `· needs ${nMIN_CONTRAST} : 1`}
            </span>
          )}
        </div>
        {!isHex(sAccent) && <Notice>Colour code must look like #047857.</Notice>}
        {isHex(sAccent) && !bValid && (
          <div className="mt-2">
            <Notice>White text on this colour is hard to read. Choose a darker colour; Save stays off until the contrast is at least {nMIN_CONTRAST} : 1.</Notice>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">
          Red, amber and green always mean the same thing (over / warning / OK), so they cannot be changed.
        </p>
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
