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
import { applyNotesMode, useNotesMode } from '../../shared/notes.js'
import { applyAppearance, contrastWithWhite, currentAccent, currentTheme, isHex, nMIN_CONTRAST, sDEFAULT_ACCENT } from '../../shared/theme.js'
import { useToast } from '../../shared/Toast.jsx'
import { aLANGS, lazy, sLANG, t } from '../../i18n/index.js'
import { changeLang } from '../../shared/langSwitch.js'
import Segmented from '../../shared/Segmented.jsx'
import { Note as ExNote } from '../../shared/Explain.jsx'

const aRGB = lazy(() => ([
  ['r', t('red'), '#f1d4d4', '#dc2626'],
  ['g', t('green'), '#d4eadb', '#16a34a'],
  ['b', t('blue'), '#d6e2f3', '#2563eb'],
]))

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
      toast.success(t('appearanceSaved'))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!vSaved) return sError ? <Notice>{sError}</Notice> : <p className="text-sm text-muted">{t('loading')}</p>

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-semibold text-body">{t('theme')}</p>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          {[
            ['light', t('light'), 'sun'],
            ['dark', t('dark'), 'moon'],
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
        <p className="mb-2 text-sm font-semibold text-body">{t('language')}</p>
        <Segmented aOptions={aLANGS} sValue={sLANG} onChange={(k) => changeLang(k, true)} sLabel={t('language')} />
        <ExNote className="mt-1 text-xs text-muted">{t('languageHint')}</ExNote>
      </div>

      <NotesModePick />

      <div>
        <p className="text-sm font-semibold text-body">{t('accentColour')}</p>
        <ExNote className="mb-3 text-xs text-muted">{t('onlyForYouUsedForButtons')}</ExNote>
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
                aria-label={t('labelValue', { label: sLabel })}
                className="w-full text-right input input-sm"
              />
            </div>
          ))}
          <div className="grid grid-cols-[3.5rem_1fr_4.5rem] items-center gap-3">
            <label htmlFor="rgb-hex" className="text-sm text-body">
              {t('hex')}
            </label>
            <input
              id="rgb-hex"
              value={sAccent.toUpperCase()}
              onChange={(e) => setAccent(e.target.value.trim())}
              maxLength={7}
              className="w-32 font-mono input input-sm"
            />
          </div>
        </div>

        <div className="mt-3">
          {bHex && (
            <span className={`pill ${bValid ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
              {t('contrast')} {nRatio.toLocaleString('en-US', { maximumFractionDigits: 2 })} : 1 {bValid ? t('easyToRead') : t('needsMinContrast1', { mIN_CONTRAST: nMIN_CONTRAST })}
            </span>
          )}
        </div>
        {!bHex && <Notice>{t('colourCodeMustLookLike047857')}</Notice>}
        {bHex && !bValid && (
          <div className="mt-2">
            <Notice>{t('whiteTextOnThisColourIs')} {nMIN_CONTRAST} : 1.</Notice>
          </div>
        )}
        <ExNote className="mt-3 text-xs text-muted">{t('redAmberAndGreenAlwaysMean')}</ExNote>
      </div>

      <Notice>{sError}</Notice>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={!bDirty || !bValid || bBusy} className="btn btn-primary">
          {bBusy ? t('pleaseWait') : t('save')}
        </button>
        {bDirty && (
          <button type="button" onClick={() => (setTheme(vSaved.Theme), setAccent(vSaved.Accent))} className="btn">
            {t('undoChanges')}
          </button>
        )}
        <button type="button" onClick={() => setAccent(sDEFAULT_ACCENT)} disabled={sAccent.toLowerCase() === sDEFAULT_ACCENT} className="btn ml-auto" title={t('defaultColourV1', { v1: sDEFAULT_ACCENT.toUpperCase() })}>
          <Icon sName="refresh" className="h-4 w-4" />
          {t('resetToDefault')}
        </button>
      </div>
    </div>
  )
}

// Penjelasan rumus & catatan: Ikon ⓘ / Teks lengkap / Sembunyikan (langsung tersimpan ke akun)
function NotesModePick() {
  const toast = useToast()
  const sMode = useNotesMode()
  async function pick(k) {
    const sOld = sMode
    applyNotesMode(k)
    try {
      await apiFetch('/settings/notes-mode', { sMethod: 'PUT', vBody: { mode: k } })
    } catch (e) {
      applyNotesMode(sOld)
      toast.error(e.message)
    }
  }
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-body">{t('notesModeTitle')}</p>
      <Segmented
        aOptions={[
          ['ICON', t('notesModeIcon')],
          ['FULL', t('notesModeFull')],
          ['HIDE', t('notesModeHide')],
        ]}
        sValue={sMode}
        onChange={pick}
        sLabel={t('notesModeTitle')}
      />
      <p className="mt-1 text-xs text-muted">{t(`notesModeHint${sMode}`)}</p>
      <p className="mt-0.5 text-xs text-muted">{t('notesModeAlways')}</p>
    </div>
  )
}
