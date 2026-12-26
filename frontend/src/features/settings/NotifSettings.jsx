// =========================
// SETTINGS › NOTIFIKASI (per orang)
// - Saklar utama email: mati = tidak ada email sama sekali, kecuali keamanan & kode reset password
// - Per jenis: Aplikasi (lonceng) dan Email (masuk email harian 07.00 WIB; keamanan & pengingat split bill langsung)
// - Keamanan terkunci: selalu aplikasi + email
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import Icon from '../../shared/Icon.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { lazy, t } from '../../i18n/index.js'

const aGROUPS = ['BILLS', 'GOALS', 'BUDGET', 'PARTNER', 'SYSTEM']
const vGROUP = lazy(() => ({
  BILLS: t('notifGroupBills'), GOALS: t('notifGroupGoals'), BUDGET: t('notifGroupBudget'),
  PARTNER: t('notifGroupPartner'), SYSTEM: t('notifGroupSystem'),
}))
const vKIND = lazy(() => ({
  BILL: [t('notifKindBill'), t('notifKindBillHint')],
  CARD: [t('notifKindCard'), t('notifKindCardHint')],
  RECUR: [t('notifKindRecur'), t('notifKindRecurHint')],
  TERM: [t('notifKindTerm'), t('notifKindTermHint')],
  AGENDA: [t('notifKindAgenda'), t('notifKindAgendaHint')],
  SETOR: [t('notifKindSetor'), t('notifKindSetorHint')],
  CAP: [t('notifKindCap'), t('notifKindCapHint')],
  CLOSE: [t('notifKindClose'), t('notifKindCloseHint')],
  PARTNER: [t('notifKindPartner'), t('notifKindPartnerHint')],
  REMIND: [t('notifKindRemind'), t('notifKindRemindHint')],
  STORAGE: [t('notifKindStorage'), t('notifKindStorageHint')],
  SECURITY: [t('notifKindSecurity'), t('notifKindSecurityHint')],
}))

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
  const setKind = (sKind, sField, b) =>
    setData((d) => ({ ...d, Kinds: d.Kinds.map((k) => (k.Kind === sKind ? { ...k, [sField]: b } : k)) }))

  async function save() {
    setBusy(true)
    try {
      const vBody = {
        email: vData.Email,
        kinds: Object.fromEntries(vData.Kinds.filter((k) => !k.Locked).map((k) => [k.Kind, { app: k.App, email: k.Email }])),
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

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-start gap-3 rounded-xl border border-line p-3">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-heading">{t('notifEmailMaster')}</span>
          <span className="block text-xs text-muted">{t('notifEmailMasterHint')}</span>
        </span>
        <Switch bOn={vData.Email} onChange={(b) => setData((d) => ({ ...d, Email: b }))} sLabel={t('notifEmailMaster')} />
      </div>

      <div className="overflow-hidden rounded-xl border border-line">
        <div className="grid grid-cols-[minmax(0,1fr)_56px_56px] items-center gap-2 bg-accent-soft px-3 py-2 text-xs font-semibold text-heading">
          <span>{t('notifType')}</span>
          <span className="text-center">{t('notifApp')}</span>
          <span className="text-center">{t('notifEmail')}</span>
        </div>
        {aGROUPS.map((sGroup) => {
          const aK = vData.Kinds.filter((k) => k.Group === sGroup)
          if (!aK.length) return null
          return (
            <div key={sGroup}>
              <p className="border-t border-line bg-sunken px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">{vGROUP[sGroup]}</p>
              {aK.map((k) => {
                const [sName, sHint] = vKIND[k.Kind] ?? [k.Kind, '']
                return (
                  <div key={k.Kind} className="grid grid-cols-[minmax(0,1fr)_56px_56px] items-center gap-2 border-t border-line px-3 py-2.5">
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-medium text-body">
                        {sName}
                        {k.Locked && <Icon sName="lock" className="h-3.5 w-3.5 text-faint" sTitle={t('notifLocked')} />}
                      </span>
                      <span className="block text-xs text-muted">{sHint}</span>
                    </span>
                    <span className="flex justify-center">
                      <Switch bOn={k.App} bDisabled={k.Locked} onChange={(b) => setKind(k.Kind, 'App', b)} sLabel={`${sName} · ${t('notifApp')}`} />
                    </span>
                    <span className="flex justify-center">
                      <Switch
                        bOn={k.Locked || (vData.Email && k.Email)}
                        bDisabled={k.Locked || !vData.Email}
                        onChange={(b) => setKind(k.Kind, 'Email', b)}
                        sLabel={`${sName} · ${t('notifEmail')}`}
                      />
                    </span>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      <p className="text-xs text-muted">{t('notifFootnote')}</p>
      <button type="button" onClick={save} disabled={bBusy || !bDirty} className="btn btn-primary">
        {bBusy ? t('saving') : t('save')}
      </button>
    </div>
  )
}
