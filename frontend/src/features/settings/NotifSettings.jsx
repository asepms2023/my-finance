// =========================
// SETTINGS › NOTIFIKASI (per orang) - satu pengaturan untuk lonceng & email
// - Saklar utama email: mati = tidak ada email sama sekali, kecuali keamanan & kode reset password
// - Per jenis: saklar Aktif + pemetaan slot. Tiap slot: lonceng dan/atau email.
//   Berjatuh tempo: H-7, H-5, H-3, H-2, H-1, Hari-H, Terlambat (sekali). Tanpa jatuh tempo: "saat terjadi"
//   (Expense Cap: 80% & 100%); kolom hari tampil abu-abu, tidak bisa dinyalakan.
// - Jenis dimatikan: pemetaannya disembunyikan (isiannya tetap disimpan). Keamanan terkunci.
// - Laptop: matriks. HP: kartu per jenis (7 kolom tidak muat).
// =========================
import { Fragment, useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import Icon from '../../shared/Icon.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { lazy, t } from '../../i18n/index.js'
import { Note } from '../../shared/Explain.jsx'

const aGROUPS = ['BILLS', 'GOALS', 'BUDGET', 'PARTNER', 'SYSTEM']
const aDUE = ['H7', 'H5', 'H3', 'H2', 'H1', 'H0', 'LATE']
const vGROUP = lazy(() => ({
  BILLS: t('notifGroupBills'), GOALS: t('notifGroupGoals'), BUDGET: t('notifGroupBudget'),
  PARTNER: t('notifGroupPartner'), SYSTEM: t('notifGroupSystem'),
}))
const vKIND = lazy(() => ({
  BILL: [t('notifKindBill'), t('notifKindBillHint2')],
  CARD: [t('notifKindCard'), t('notifKindCardHint')],
  RECUR: [t('notifKindRecur'), t('notifKindRecurHint2')],
  TERM: [t('notifKindTerm'), t('notifKindTermHint2')],
  AGENDA: [t('notifKindAgenda'), t('notifKindAgendaHint2')],
  SETOR: [t('notifKindSetor'), t('notifKindSetorHint')],
  CAP: [t('notifKindCap'), t('notifKindCapHint2')],
  CLOSE: [t('notifKindClose'), t('notifKindCloseHint')],
  PARTNER: [t('notifKindPartner'), t('notifKindPartnerHint')],
  REMIND: [t('notifKindRemind'), t('notifKindRemindHint')],
  STORAGE: [t('notifKindStorage'), t('notifKindStorageHint')],
  SECURITY: [t('notifKindSecurity'), t('notifKindSecurityHint')],
}))
const vINSTANT = { PARTNER: 1, REMIND: 1, SECURITY: 1 }
function slotLabel(sKind, s) {
  if (s === 'LATE') return t('notifLate')
  if (s === 'H0') return t('notifDueDay')
  if (s === 'NOW') return vINSTANT[sKind] ? t('notifInstant') : t('notifWhenHappens')
  if (s === '80' || s === '100') return `${s}%`
  return `H-${s.slice(1)}`
}

function Switch({ bOn, onChange, bDisabled, sLabel }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={bOn}
      aria-label={sLabel}
      disabled={bDisabled}
      onClick={() => onChange(!bOn)}
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        bOn ? 'bg-success' : 'bg-line-strong'
      }`}
    >
      <span className={`absolute h-4 w-4 rounded-full bg-white shadow transition-[left] ${bOn ? 'left-5' : 'left-1'}`} />
    </button>
  )
}

// satu chip: lonceng atau email untuk satu slot
function Chip({ sIcon, bOn, bDisabled, onChange, sLabel, sText }) {
  return (
    <button
      type="button"
      aria-pressed={bOn}
      aria-label={sLabel}
      title={sLabel}
      disabled={bDisabled}
      onClick={() => onChange(!bOn)}
      className={`inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md border px-1.5 text-[11px] disabled:cursor-not-allowed ${
        bOn ? 'border-success bg-success-soft text-success' : 'border-line text-faint hover:bg-sunken'
      } ${bDisabled && !bOn ? 'opacity-50' : ''}`}
    >
      <Icon sName={sIcon} className="h-3.5 w-3.5" />
      {sText}
    </button>
  )
}

export default function NotifSettings() {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [vSaved, setSaved] = useState(null)
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)

  useEffect(() => {
    apiFetch('/notify/prefs')
      .then((d) => (setData(d), setSaved(d)))
      .catch((e) => setError(e.message))
  }, [])
  if (sError) return <p className="text-sm text-danger">{sError}</p>
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>

  const bDirty = JSON.stringify(vData) !== JSON.stringify(vSaved)
  const upd = (sKind, fn) => setData((d) => ({ ...d, Kinds: d.Kinds.map((k) => (k.Kind === sKind ? fn(k) : k)) }))
  const setOn = (sKind, b) => upd(sKind, (k) => ({ ...k, On: b }))
  const setSlot = (sKind, sSlot, sField, b) =>
    upd(sKind, (k) => ({ ...k, Slots: { ...k.Slots, [sSlot]: { ...k.Slots[sSlot], [sField]: b } } }))

  async function save() {
    setBusy(true)
    try {
      const vBody = {
        email: vData.Email,
        kinds: Object.fromEntries(
          vData.Kinds.filter((k) => !k.Locked).map((k) => [
            k.Kind,
            { on: k.On, slots: Object.fromEntries(Object.entries(k.Slots).map(([s, c]) => [s, { app: c.App, email: c.Email }])) },
          ]),
        ),
      }
      const d = await apiFetch('/notify/prefs', { sMethod: 'PUT', vBody })
      setData(d)
      setSaved(d)
      toast.success(t('notifSaved'))
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  // pasangan chip lonceng + email untuk satu slot
  function pair(k, s, sName, bText = false) {
    const c = k.Slots[s]
    const sSlot = slotLabel(k.Kind, s)
    return (
      <span className="inline-flex gap-1">
        <Chip sIcon="bell" bOn={c.App} bDisabled={k.Locked} onChange={(b) => setSlot(k.Kind, s, 'App', b)} sLabel={`${sName} · ${sSlot} · ${t('notifApp')}`} sText={bText ? t('notifApp') : ''} />
        <Chip
          sIcon="mail"
          bOn={k.Locked || (vData.Email && c.Email)}
          bDisabled={k.Locked || !vData.Email}
          onChange={(b) => setSlot(k.Kind, s, 'Email', b)}
          sLabel={`${sName} · ${sSlot} · ${t('notifEmail')}`}
          sText={bText ? t('notifEmail') : ''}
        />
      </span>
    )
  }

  const aRows = aGROUPS.map((g) => [g, vData.Kinds.filter((k) => k.Group === g)]).filter(([, a]) => a.length)

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-start gap-3 rounded-xl border border-line p-3">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-heading">{t('notifEmailMaster')}</span>
          <span className="block text-xs text-muted">{t('notifEmailMasterHint2')}</span>
        </span>
        <Switch bOn={vData.Email} onChange={(b) => setData((d) => ({ ...d, Email: b }))} sLabel={t('notifEmailMaster')} />
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1"><Icon sName="bell" className="h-3.5 w-3.5" /> {t('notifLegendApp')}</span>
        <span className="inline-flex items-center gap-1"><Icon sName="mail" className="h-3.5 w-3.5" /> {t('notifLegendEmail')}</span>
        <span>{t('notifLegendTap')}</span>
      </p>

      {/* Laptop: matriks */}
      <div className="hidden overflow-x-auto rounded-xl border border-line lg:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-accent-soft text-xs text-heading">
              <th className="px-3 py-2 text-left font-semibold">{t('notifType')}</th>
              <th className="px-2 py-2 font-semibold">{t('notifActive')}</th>
              {aDUE.map((s) => (
                <th key={s} className="px-1 py-2 font-semibold whitespace-nowrap">{slotLabel('', s)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {aRows.map(([g, aK]) => (
              <Fragment key={g}>
                <tr>
                  <td colSpan={9} className="border-t border-line bg-sunken px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{vGROUP[g]}</td>
                </tr>
                {aK.map((k) => {
                  const [sName, sHint] = vKIND[k.Kind] ?? [k.Kind, '']
                  return (
                    <tr key={k.Kind} className="border-t border-line">
                      <td className="px-3 py-2 align-middle">
                        <span className="flex items-center gap-1.5 font-medium text-body">
                          {sName}
                          {k.Locked && <Icon sName="lock" className="h-3.5 w-3.5 text-faint" sTitle={t('notifLocked')} />}
                        </span>
                        <span className="block text-xs text-muted">{sHint}</span>
                      </td>
                      <td className="px-2 text-center">
                        <Switch bOn={k.On} bDisabled={k.Locked} onChange={(b) => setOn(k.Kind, b)} sLabel={`${sName} · ${t('notifActive')}`} />
                      </td>
                      {!k.On ? (
                        <td colSpan={7} className="px-2 py-2 text-center text-xs text-muted">{t('notifOffMapping')}</td>
                      ) : k.Mode === 'DUE' ? (
                        aDUE.map((s) => (
                          <td key={s} className="px-1 py-2 text-center">
                            {k.SlotsAllowed.includes(s) ? pair(k, s, sName) : <span className="text-xs text-faint">–</span>}
                          </td>
                        ))
                      ) : (
                        <>
                          <td colSpan={5} className="bg-sunken/60 px-2 py-2 text-center text-xs text-faint">{t('notifNoDueDate')}</td>
                          <td colSpan={2} className="px-2 py-2">
                            <span className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                              {k.SlotsAllowed.map((s) => (
                                <span key={s} className="inline-flex items-center gap-1.5 text-xs text-muted">
                                  {slotLabel(k.Kind, s)} {pair(k, s, sName)}
                                </span>
                              ))}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* HP: kartu per jenis */}
      <div className="space-y-3 lg:hidden">
        {aRows.map(([g, aK]) => (
          <div key={g} className="space-y-2">
            <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{vGROUP[g]}</p>
            {aK.map((k) => {
              const [sName, sHint] = vKIND[k.Kind] ?? [k.Kind, '']
              return (
                <div key={k.Kind} className="rounded-xl border border-line p-3">
                  <div className="flex items-start gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-semibold text-heading">
                        {sName}
                        {k.Locked && <Icon sName="lock" className="h-3.5 w-3.5 text-faint" sTitle={t('notifLocked')} />}
                      </span>
                      <span className="block text-xs text-muted">{sHint}</span>
                    </span>
                    <Switch bOn={k.On} bDisabled={k.Locked} onChange={(b) => setOn(k.Kind, b)} sLabel={`${sName} · ${t('notifActive')}`} />
                  </div>
                  {k.On &&
                    (k.Mode === 'DUE' ? (
                      <div className="mt-2.5 space-y-1.5">
                        {[['App', 'bell'], ['Email', 'mail']].map(([sF, sIcon]) => (
                          <div key={sF} className="flex items-start gap-2">
                            <Icon sName={sIcon} className="mt-1.5 h-4 w-4 shrink-0 text-muted" sTitle={sF === 'App' ? t('notifApp') : t('notifEmail')} />
                            <span className="grid min-w-0 flex-1 grid-cols-7 gap-0.5">
                              {k.SlotsAllowed.map((s) => {
                                const bOn = sF === 'Email' ? vData.Email && k.Slots[s].Email : k.Slots[s].App
                                return (
                                  <button
                                    key={s}
                                    type="button"
                                    aria-pressed={bOn}
                                    disabled={sF === 'Email' && !vData.Email}
                                    onClick={() => setSlot(k.Kind, s, sF, !k.Slots[s][sF])}
                                    title={slotLabel(k.Kind, s)}
                                    className={`h-7 min-w-0 rounded-md border px-0 text-[10.5px] whitespace-nowrap disabled:opacity-50 ${
                                      bOn ? 'border-success bg-success-soft font-semibold text-success' : 'border-line text-muted'
                                    }`}
                                  >
                                    {s === 'LATE' ? t('notifLateShort') : slotLabel(k.Kind, s)}
                                  </button>
                                )
                              })}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                        {k.SlotsAllowed.map((s) => (
                          <span key={s} className="inline-flex items-center gap-1.5 text-xs text-muted">
                            {slotLabel(k.Kind, s)} {pair(k, s, sName, true)}
                          </span>
                        ))}
                      </div>
                    ))}
                  {!k.On && <p className="mt-1.5 text-xs text-muted">{t('notifOffMapping')}</p>}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      <Note className="text-xs text-muted">{t('notifFootnote2')}</Note>
      <button type="button" onClick={save} disabled={bBusy || !bDirty} className="btn btn-primary">
        {bBusy ? t('saving') : t('save')}
      </button>
    </div>
  )
}
