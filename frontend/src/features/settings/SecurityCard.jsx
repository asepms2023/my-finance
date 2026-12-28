// =========================
// PIN MASUK + PERANGKAT TEPERCAYA
// PIN: satu per akun, dipakai di semua perangkat tepercaya. Buat/ubah/hapus wajib password.
// Perangkat: dicabut satu-satu atau semua; yang dicabut wajib masuk dengan password lagi.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { useAuth } from '../../shared/AuthContext.jsx'
import { Notice } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import Sheet from '../../shared/Sheet.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { fmtDate } from '../../shared/dates.js'
import { sLOCALE, t } from '../../i18n/index.js'
import PinPad from '../auth/PinPad.jsx'
import { useReloadOnLang } from '../../shared/events.js'

function lastUsed(sIso) {
  if (!sIso) return '-'
  const d = new Date(sIso)
  const sTime = d.toLocaleTimeString(sLOCALE, { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
  const sDay = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
  const dNow = new Date()
  const sToday = dNow.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
  const sYest = new Date(dNow.getTime() - 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
  if (sDay === sToday) return `${t('todayCap')} ${sTime}`
  if (sDay === sYest) return `${t('yesterdayCap')} ${sTime}`
  return fmtDate(sDay)
}

export default function SecurityCard() {
  const toast = useToast()
  const { refreshUser } = useAuth()
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [sSheet, setSheet] = useState('') // pin | removePin | trust | revokeAll | dev:<id>

  const load = useCallback(() => {
    apiFetch('/auth/security').then(setData).catch((e) => setError(e.message))
  }, [])
  useEffect(load, [load])
  useReloadOnLang(load)

  function done(sMsg) {
    setSheet('')
    toast.success(sMsg)
    load()
    refreshUser().catch(() => {})
  }

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">{t('pleaseWait')}</p>

  const aDev = vData.Devices
  const bThisTrusted = aDev.some((d) => d.IsThis)
  const vRevoke = sSheet.startsWith('dev:') ? aDev.find((d) => `dev:${d.DeviceId}` === sSheet) : null

  return (
    <div className="space-y-6">
      {/* ===== PIN ===== */}
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-heading">{t('pinLogin')}</p>
            <p className="mt-0.5 text-sm text-muted">
              {vData.HasPin ? (
                <>
                  <span className="mr-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{t('pinActive')}</span>
                  {t('pinUsedOnAll')} {vData.PinSet && t('createdOn', { date: fmtDate(vData.PinSet) })}
                </>
              ) : (
                t('pinNotSet')
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => setSheet('pin')}>
              {vData.HasPin ? t('changePin') : t('createPin')}
            </button>
            {vData.HasPin && (
              <button type="button" className="btn btn-danger-outline" onClick={() => setSheet('removePin')}>
                {t('removePin')}
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">{t('pinRules')}</p>
      </div>

      {/* ===== PERANGKAT ===== */}
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-heading">{t('trustedDevices')}</p>
            <p className="mt-0.5 text-sm text-muted">{t('trustedDevicesSub', { n: aDev.length })}</p>
          </div>
          <div className="flex gap-2">
            {!bThisTrusted && (
              <button type="button" className="btn" onClick={() => setSheet('trust')}>
                {t('trustThisDevice')}
              </button>
            )}
            {aDev.length > 0 && (
              <button type="button" className="btn btn-danger-outline" onClick={() => setSheet('revokeAll')}>
                {t('revokeAll')}
              </button>
            )}
          </div>
        </div>

        {aDev.length === 0 ? (
          <p className="mt-3 rounded-xl bg-sunken p-3 text-sm text-muted">{t('noTrustedDevices')}</p>
        ) : (
          <>
            {/* laptop: tabel */}
            <div className="tbl-scroll mt-3 hidden rounded-xl border border-line sm:block">
              <table className="w-full text-sm">
                <thead className="thead-acc text-left text-xs">
                  <tr>
                    <th className="px-3 py-2 font-semibold">{t('device')}</th>
                    <th className="px-3 py-2 font-semibold">{t('lastUsed')}</th>
                    <th className="px-3 py-2 font-semibold">{t('lastIp')}</th>
                    <th className="px-3 py-2 font-semibold">{t('trustedSince')}</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {aDev.map((d) => (
                    <tr key={d.DeviceId} className="border-t border-line align-top">
                      <td className="px-3 py-2.5">
                        <DevName d={d} />
                      </td>
                      <td className="px-3 py-2.5">
                        {lastUsed(d.LastUsed)}
                        <IdleNote d={d} />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted">{d.LastIp || '-'}</td>
                      <td className="px-3 py-2.5 text-muted">{d.Since ? fmtDate(d.Since.slice(0, 10)) : '-'}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button type="button" className="cursor-pointer text-sm font-semibold text-danger hover:underline" onClick={() => setSheet(`dev:${d.DeviceId}`)}>
                          {t('revoke')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* HP: kartu */}
            <ul className="mt-3 space-y-2 sm:hidden">
              {aDev.map((d) => (
                <li key={d.DeviceId} className="rounded-xl border border-line p-3">
                  <div className="flex items-start justify-between gap-2">
                    <DevName d={d} />
                    <button type="button" className="cursor-pointer text-sm font-semibold text-danger" onClick={() => setSheet(`dev:${d.DeviceId}`)}>
                      {t('revoke')}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {t('lastUsed')}: {lastUsed(d.LastUsed)} · {d.LastIp || '-'}
                  </p>
                  <IdleNote d={d} />
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-3 text-xs text-muted">{t('autoRevokeNote')}</p>
      </div>

      {sSheet === 'pin' && <PinSheet bChange={vData.HasPin} onClose={() => setSheet('')} onDone={() => done(t('pinSavedMsg'))} />}
      {sSheet === 'removePin' && (
        <PasswordSheet
          sTitle={t('removePin')}
          sNote={t('removePinNote')}
          sAction={t('removePin')}
          bDanger
          fnSubmit={(sPw) => apiFetch('/auth/pin/remove', { sMethod: 'POST', vBody: { password: sPw } })}
          onClose={() => setSheet('')}
          onDone={() => done(t('pinRemovedMsg'))}
        />
      )}
      {sSheet === 'trust' && (
        <PasswordSheet
          sTitle={t('trustThisDevice')}
          sNote={t('trustThisDeviceHint')}
          sAction={t('trustThisDevice')}
          fnSubmit={(sPw) => apiFetch('/auth/trust-this-device', { sMethod: 'POST', vBody: { password: sPw } })}
          onClose={() => setSheet('')}
          onDone={() => done(t('deviceTrustedMsg'))}
        />
      )}
      {sSheet === 'revokeAll' && (
        <ConfirmSheet
          sTitle={t('revokeAll')}
          sNote={t('revokeAllNote', { n: aDev.length })}
          fnSubmit={() => apiFetch('/auth/devices/revoke-all', { sMethod: 'POST' })}
          onClose={() => setSheet('')}
          onDone={() => done(t('devicesRevokedMsg'))}
        />
      )}
      {vRevoke && (
        <ConfirmSheet
          sTitle={`${t('revoke')} ${vRevoke.Name}`}
          sNote={vRevoke.IsThis ? t('revokeThisNote') : t('revokeOtherNote')}
          fnSubmit={() => apiFetch(`/auth/devices/${vRevoke.DeviceId}`, { sMethod: 'DELETE' })}
          onClose={() => setSheet('')}
          onDone={() => done(t('deviceRevokedMsg'))}
        />
      )}
    </div>
  )
}

function DevName({ d }) {
  return (
    <span className="font-semibold text-ink">
      {d.Name}
      {d.IsThis && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-link">{t('thisDevice')}</span>}
    </span>
  )
}

function IdleNote({ d }) {
  if (d.IdleDays < 60) return null
  return <span className="mt-0.5 block text-xs text-warning">{t('autoRevokeIn', { n: d.IdleDays, left: d.ExpiresInDays })}</span>
}

// ===== Sheet: buat/ubah PIN (password lalu PIN dua kali) =====
function PinSheet({ bChange, onClose, onDone }) {
  const [sPw, setPw] = useState('')
  const [bPwOk, setPwOk] = useState(false)
  const [sFirst, setFirst] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [nReset, setReset] = useState(0)

  async function onComplete(sPin) {
    if (!sFirst) {
      setFirst(sPin)
      setError('')
      setReset((n) => n + 1)
      return
    }
    if (sPin !== sFirst) {
      setFirst('')
      setError(t('pinNotMatch'))
      setReset((n) => n + 1)
      return
    }
    setBusy(true)
    try {
      await apiFetch('/auth/pin', { sMethod: 'POST', vBody: { password: sPw, pin: sPin } })
      onDone()
    } catch (e) {
      setFirst('')
      setError(e.message)
      setReset((n) => n + 1)
      if (/password/i.test(e.message)) setPwOk(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet sTitle={bChange ? t('changePin') : t('createPin')} onClose={onClose} sWidth="sm:max-w-sm">
      {!bPwOk ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (sPw) setPwOk(true)
          }}
          className="space-y-3"
        >
          <FormField sLabel={t('confirmWithYourPassword')} type="password" autoComplete="current-password" value={sPw} onChange={(e) => setPw(e.target.value)} required />
          <Notice>{sError}</Notice>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={!sPw}>{t('next')}</button>
            <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          </div>
        </form>
      ) : (
        <div>
          <p className="mb-4 text-center text-sm text-muted">{sFirst ? t('repeatPin') : t('createPinHint')}</p>
          <PinPad onComplete={onComplete} bBusy={bBusy} nResetKey={nReset} />
          <div className="mt-3">
            <Notice>{sError}</Notice>
          </div>
        </div>
      )}
    </Sheet>
  )
}

function PasswordSheet({ sTitle, sNote, sAction, bDanger, fnSubmit, onClose, onDone }) {
  const [sPw, setPw] = useState('')
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  return (
    <Sheet sTitle={sTitle} onClose={onClose} sWidth="sm:max-w-sm">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            await fnSubmit(sPw)
            onDone()
          } catch (vErr) {
            setError(vErr.message)
            setBusy(false)
          }
        }}
        className="space-y-3"
      >
        {sNote && <p className="text-sm text-muted">{sNote}</p>}
        <FormField sLabel={t('confirmWithYourPassword')} type="password" autoComplete="current-password" value={sPw} onChange={(e) => setPw(e.target.value)} required />
        <Notice>{sError}</Notice>
        {/* form biasa: [Aksi] [Batal] rata kiri; tindakan berisiko (merah): [Batal] [Aksi] rata kanan */}
        <div className={`flex flex-wrap gap-2 ${bDanger ? 'flex-row-reverse justify-start' : ''}`}>
          <button type="submit" className={`btn ${bDanger ? 'btn-danger' : 'btn-primary'}`} disabled={bBusy || !sPw}>
            {bBusy ? t('pleaseWait') : sAction}
          </button>
          <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
        </div>
      </form>
    </Sheet>
  )
}

function ConfirmSheet({ sTitle, sNote, fnSubmit, onClose, onDone }) {
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  return (
    <Sheet sTitle={sTitle} onClose={onClose} sWidth="sm:max-w-sm">
      <p className="text-sm text-muted">{sNote}</p>
      <div className="mt-3">
        <Notice>{sError}</Notice>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={bBusy}
          onClick={async () => {
            setBusy(true)
            try {
              await fnSubmit()
              onDone()
            } catch (e) {
              setError(e.message)
              setBusy(false)
            }
          }}
        >
          {bBusy ? t('pleaseWait') : t('revoke')}
        </button>
      </div>
    </Sheet>
  )
}
