// =========================
// MYFFAFIN001 - OVERVIEW
// Hari ini (aman belanja + cincin laju, tambah cepat) · Aktivitas terakhir · Perlu diurus · Uang kita · Analisa (grafik, dimuat terpisah)
// =========================
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fetchFresh, peek } from '../../shared/swr.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { fmtDate } from '../../shared/dates.js'
import { sDATA_CHANGED, useReloadOnLang } from '../../shared/events.js'
import { rp } from './chartFormat.js'
import ClosingBanner from './ClosingBanner.jsx'
import MoneyCard from './MoneyCard.jsx'
import { t as tr } from '../../i18n/index.js'
import { Attention, Recent, Section, Today } from './OverviewParts.jsx'

const AnalysisSection = lazy(() => import('./AnalysisSection.jsx')) // grafik (Recharts) dimuat belakangan

export default function OverviewPage() {
  // data terakhir (di memori tab ini) langsung tampil saat kembali ke Overview, lalu diperbarui di belakang
  const [vData, setData] = useState(() => peek('/overview'))
  const [aAlerts, setAlerts] = useState(() => peek('/overview/goal-alerts')?.GoalAlerts ?? [])
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')
  const [nVer, setVer] = useState(0)

  // ringkasan utama, peringatan Setoran & pilihan form dimuat bersamaan (server menghitungnya paralel);
  // ringkasan tampil begitu datang, peringatan menyusul tanpa saling menunggu
  const load = useCallback(() => {
    fetchFresh(
      '/overview',
      (d) => {
        setData(d)
        setError('')
      },
      (e) => setError(e.message),
    )
    fetchFresh('/overview/goal-alerts', (a) => setAlerts(a.GoalAlerts))
    apiFetch('/transactions/options').then(setOptions).catch(() => {})
  }, [])
  useEffect(load, [load])
  useReloadOnLang(load)
  // data berubah dari tombol ⊕ (HP) -> muat ulang
  useEffect(() => {
    const fn = () => (load(), setVer((n) => n + 1))
    window.addEventListener(sDATA_CHANGED, fn)
    return () => window.removeEventListener(sDATA_CHANGED, fn)
  }, [load])

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">{tr('loading')}</p>
  if (!vData.GoLive)
    return (
      <Notice sType="warn">
        {tr('welcomeToMyfinaaStartWith')} <Link to="/settings" className="underline">{tr('usersSettingsInitialSetup')}</Link>.
      </Notice>
    )

  const refresh = () => (load(), setVer((n) => n + 1))
  return (
    <div className="page page-wide">
      <div className="grid gap-5 lg:grid-cols-12">
        <Today t={vData.Today} vOptions={vOptions} onAdded={refresh} />
        <Recent aRecent={vData.Recent} />
      </div>
      <ClosingBanner c={vData.Attention.Closing} onChanged={refresh} />
      {aAlerts.map((g) => (
        <p key={g.GoalId} className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          <b>{g.Goal}:</b>{' '}
          {g.Item
            ? tr(g.Date ? 'stWarnItem' : 'stWarnItemUndated', { item: g.Item, amount: rp(g.Amount), date: g.Date ? fmtDate(g.Date) : g.Label, period: g.Label, funds: rp(g.Funds), short: rp(g.Short) })
            : tr('stWarnPlain', { period: g.Label, short: rp(g.Short) })}{' '}
          <Link to={`/savings/${g.GoalId}?tab=setoran&n=${g.Period}`} className="font-semibold underline">{tr('stOpenTab')}</Link>
        </p>
      ))}
      <Attention a={vData.Attention} />
      <MoneyCard m={vData.Money} vEF={vData.Emergency} vEFKita={vData.EmergencyKita} />
      <Suspense fallback={<Section sTitle={tr('analysis')}><p className="text-sm text-muted">{tr('loadingCharts')}</p></Section>}>
        <AnalysisSection sMe={vData.Me} sPartner={vData.PartnerName} nVersion={nVer} />
      </Suspense>
    </div>
  )
}
