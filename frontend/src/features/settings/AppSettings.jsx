// =========================
// MYFFAFIN010 - PENGATURAN APLIKASI: umum (berdua), milik saya, go-live
// =========================
import { useDemo } from '../../shared/demo.js'
import { DemoLocked } from '../../shared/DemoParts.jsx'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import { useToast } from '../../shared/Toast.jsx'
import CategoryManager from './CategoryManager.jsx'
import ExportExcel from './ExportExcel.jsx'
import StorageCard from './StorageCard.jsx'
import ArchiveCard from './ArchiveCard.jsx'
import InitialSetup from './InitialSetup.jsx'
import ReminderPreview from './ReminderPreview.jsx'
import NotifSettings from './NotifSettings.jsx'
import { Section } from './SettingsHub.jsx'
import { sLOCALE, t } from '../../i18n/index.js'
import { Note } from '../../shared/Explain.jsx'
import { fmtDate } from '../../shared/dates.js'


function SaveBar({ bBusy }) {
  return (
    <div className="mt-4">
      <button
        type="submit"
        disabled={bBusy}
        className="btn btn-primary"
      >
        {bBusy ? t('saving') : t('save')}
      </button>
    </div>
  )
}

function useSaver(onSaved, sSuccess) {
  const toast = useToast()
  const [bBusy, setBusy] = useState(false)
  async function save(sPath, vBody) {
    setBusy(true)
    try {
      const vData = await apiFetch(sPath, { sMethod: 'PUT', vBody })
      toast.success(sSuccess)
      onSaved(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }
  return { bBusy, save }
}

function GlobalForm({ vGlobal, onSaved }) {
  const [nStartDay, setStartDay] = useState(vGlobal.StartDay)
  const [nBuffer, setBuffer] = useState(vGlobal.BufferPct)
  const [bPenalty, setPenalty] = useState(vGlobal.Penalty)
  const aDays = vGlobal.NotifDays // pengingat jatuh tempo kini diatur per orang di Notifikasi; nilai lama tetap dikirim
  const [nAutoClose, setAutoClose] = useState(vGlobal.AutoCloseDays || 3)
  const [nEF, setEF] = useState(vGlobal.EFMonths || 6)
  const [bUseHist, setUseHist] = useState(vGlobal.UseHistory !== false)
  const vSaver = useSaver(onSaved, t('sharedSettingsSaved'))


  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        vSaver.save('/settings/global', {
          startDay: Number(nStartDay),
          bufferPct: Number(nBuffer),
          penalty: bPenalty,
          notifDays: aDays,
          autoCloseDays: nAutoClose,
          efMonths: Number(nEF),
          useHistory: bUseHist,
        })
      }}
      noValidate
      className="space-y-4"
    >
      <FormField
        sLabel={t('periodStartDay')}
        type="number"
        min={1}
        max={28}
        value={nStartDay}
        onChange={(e) => setStartDay(e.target.value)}
        sHint={t('sharedByBothOfYouChanging')}
        required
      />
      <FormField
        sLabel={t('adjustmentBuffer')}
        type="number"
        min={0}
        max={50}
        value={nBuffer}
        onChange={(e) => setBuffer(e.target.value)}
        sHint={t('extraReserveForBillsWhoseAmount')}
        required
      />
      <label className="block text-sm">
        <span className="font-medium text-body">{t('emergencyFundTarget')}</span>
        <select
          value={nEF}
          onChange={(e) => setEF(e.target.value)}
          className="mt-1 block w-full max-w-full sm:w-auto input input-sm"
        >
          {[3, 6, 9, 12].map((n) => (
            <option key={n} value={n}>
              {n} {t('monthsOfEverydaySpendingInstallments')}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-muted">
          {t('usedByOverviewPaylaterAdvisorAnd')}
        </span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={bPenalty} onChange={(e) => setPenalty(e.target.checked)} className="h-4 w-4" />
        {t('carryLastPeriodSOverspendingInto')}
      </label>
      <div>
        <span className="text-sm font-medium text-body">{t('closeThePeriodAutomatically')}</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {[3, 7].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setAutoClose(n)}
              className={`rounded-full border px-3 py-1 text-sm ${
                nAutoClose === n ? 'border-accent bg-accent text-white' : 'border-line-strong text-muted'
              }`}
            >
              {n} {t('daysAfterItEnds')}
            </button>
          ))}
        </div>
        <Note className="mt-1 text-xs text-muted">
          {t('ifNobodyClosesAPeriodIt')} {nAutoClose + 1} {t('afterItEndsEGA')}{' '}
          {23 + nAutoClose + 1} {t('decAt0700YouCan')}
        </Note>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={bUseHist} onChange={(e) => setUseHist(e.target.checked)} className="mt-0.5 h-4 w-4" />
        <span>
          {t('useThePreGoLiveSummary')}
          <span className="block text-xs text-muted">
            {t('offAveragesPaylaterAdvisorSmartSavings')}
          </span>
        </span>
      </label>
      <SaveBar {...vSaver} />
    </form>
  )
}

function MeForm({ vMe, onSaved }) {
  const [nPayDay, setPayDay] = useState(vMe.PayDay)
  const vSaver = useSaver(onSaved, t('yourPreferencesSaved'))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        vSaver.save('/settings/me', { payDay: Number(nPayDay) })
      }}
      noValidate
      className="space-y-4"
    >
      <FormField
        sLabel={t('latestPayday131')}
        type="number"
        min={1}
        max={31}
        value={nPayDay}
        onChange={(e) => setPayDay(e.target.value)}
        sHint={t('useTheLatestDateYourSalary')}
        required
      />
      <SaveBar {...vSaver} />
    </form>
  )
}

function GoLiveForm({ vGlobal, aOptions, onSaved }) {
  const [sCode, setCode] = useState(aOptions.find((v) => v.Start === vGlobal.GoLive)?.Code ?? '')
  const vSaver = useSaver(onSaved, t('goLiveDateSaved'))

  if (vGlobal.SetupDone) {
    return <p className="text-sm text-muted">{t('goLiveDate')} <b>{fmtDate(vGlobal.GoLive)}</b> {t('initialSetupFinished')}</p>
  }
  const vSel = aOptions.find((v) => v.Code === sCode)
  const fmt = (s) =>
    new Date(`${s}T00:00:00`).toLocaleDateString(sLOCALE, { day: '2-digit', month: 'short', year: 'numeric' })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!sCode) return
        vSaver.save('/settings/go-live', { periodCode: sCode })
      }}
      className="space-y-3"
    >
      <p className="text-sm text-muted">
        {t('theFirstPeriodRecordedInFull')}
      </p>
      {vGlobal.GoLive && !vSel && (
        <p className="text-sm text-muted">
          {t('currentGoLive')} <b>{fmt(vGlobal.GoLive)}</b>
        </p>
      )}
      <select
        value={sCode}
        onChange={(e) => setCode(e.target.value)}
        className="w-full input"
      >
        <option value="" disabled>{t('chooseGoLiveDate')}</option>
        {aOptions.map((v) => (
          <option key={v.Code} value={v.Code}>
            {fmt(v.Start)} {t('period4')} {v.Label}
            {v.Started ? t('alreadyStarted') : ''}
          </option>
        ))}
      </select>
      {vSel?.Started && (
        <p className="text-xs text-warning">
          {t('thisPeriodAlreadyStartedOn')} {fmt(vSel.Start)}{t('youMustRecordEveryTransactionSince')}
        </p>
      )}
      <SaveBar {...vSaver} />
    </form>
  )
}

export default function AppSettings() {
  const bDemo = useDemo()
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [nVersion, setVersion] = useState(0)

  useEffect(() => {
    apiFetch('/settings').then(setData).catch((vErr) => setError(vErr.message))
  }, [])

  const onSaved = (vNew) => {
    setData(vNew)
    setVersion((n) => n + 1)
  }

  // Judul semua bagian langsung tampil (tidak menunggu /settings). Isi bagian dimuat saat bagian itu dibuka;
  // hanya bagian yang butuh /settings yang menunggu datanya.
  const vWait = sError ? <Notice>{sError}</Notice> : <p className="text-sm text-muted">{t('loadingSettings')}</p>

  return (
    <>
      {/* Initial Setup hanya tampil sebelum selesai; sesudahnya tinggal "Pre-go-live summary" di bagian bawah */}
      {vData && !vData.Global.SetupDone && (
        <Section sKey="setup" sIcon="flag" nOrder={1} sTitle={t('initialSetup')} sDesc={t('setDescSetup')}>
          <InitialSetup
            nVersion={nVersion}
            GoLiveForm={
              <GoLiveForm key={`g${nVersion}`} vGlobal={vData.Global} aOptions={vData.GoLiveOptions} onSaved={onSaved} />
            }
          />
        </Section>
      )}
      <Section sKey="prefs" sIcon="sliders" nOrder={50} sTitle={t('myPreferences')} sDesc={t('setDescPrefs')}>
        {vData ? <MeForm key={`m${nVersion}`} vMe={vData.Me} onSaved={onSaved} /> : vWait}
      </Section>
      <Section sKey="notif" sIcon="bell" nOrder={40} sTitle={t('notifications')} sDesc={t('setDescNotif')}>
        <NotifSettings />
      </Section>
      <Section sKey="shared" sIcon="users" nOrder={60} sTitle={t('sharedSettingsBothOfYou')} sDesc={t('setDescShared')}>
        {bDemo ? <DemoLocked sText={t('demoLockedShared')} /> : vData ? <GlobalForm key={`s${nVersion}`} vGlobal={vData.Global} onSaved={onSaved} /> : vWait}
      </Section>
      <Section sKey="categories" sIcon="tag" nOrder={70} sTitle={t('categories')} sDesc={t('setDescCategories')}>
        <CategoryManager />
      </Section>
      <Section sKey="email" sIcon="mail" nOrder={45} sTitle={t('emailRemindersToday')} sDesc={t('setDescEmail')}>
        {bDemo && <div className="mb-3"><DemoLocked sText={t('demoNoEmail')} /></div>}
        <ReminderPreview nVersion={nVersion} />
      </Section>
      <Section sKey="export" sIcon="download" nOrder={90} sTitle={t('exportToExcel')} sDesc={t('setDescExport')}>
        {bDemo ? <p className="text-sm text-muted">{t('demoNoDownload')}</p> : <ExportExcel />}
      </Section>
      {vData?.Global.SetupDone && (
        <Section sKey="history" sIcon="calendar" nOrder={100} sTitle={t('preGoLiveSummary')} sDesc={t('setDescHistory')}>
          <InitialSetup nVersion={nVersion} GoLiveForm={null} bSummaryOnly bUseHistory={vData.Global.UseHistory} />
        </Section>
      )}
      <Section sKey="storage" sIcon="database" nOrder={120} sTitle={t('storage')} sDesc={t('setDescStorage')}>
        <StorageCard />
      </Section>
      <Section sKey="archive" sIcon="archive" nOrder={130} sTitle={t('freeUpSpaceArchiveOldData')} sDesc={t('setDescArchive')}>
        {bDemo ? <p className="text-sm text-muted">{t('demoNoDownload')}</p> : <ArchiveCard />}
      </Section>
    </>
  )
}
