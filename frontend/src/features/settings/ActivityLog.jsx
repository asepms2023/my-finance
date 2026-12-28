// =========================
// LOG AKTIVITAS (Settings) - siapa melakukan apa & kapan (Anda, pasangan, sistem)
// - Filter: siapa, jenis, rentang hari, cari (label/isi). Halaman dari server, 20 per halaman (‹ ›).
// - Laptop: tabel standar; HP: kartu. Ketuk "Detail" untuk isi lengkap. Hanya baca.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import Icon from '../../shared/Icon.jsx'
import { useReloadOnLang } from '../../shared/events.js'
import { useSticky } from '../../shared/sticky.js'
import { lazy, sLOCALE, t } from '../../i18n/index.js'
import { Note } from '../../shared/Explain.jsx'

const nSIZE = 20
const vGROUP = lazy(() => ({
  TRANS: t('actGroupTrans'), TRANSFER: t('actGroupTransfer'), WALLET: t('actGroupWallet'), INSTALL: t('actGroupInstall'),
  GOAL: t('actGroupGoal'), BUDGET: t('actGroupBudget'), PERIOD: t('actGroupPeriod'), SPLIT: t('actGroupSplit'),
  RECUR: t('actGroupRecur'), SETTINGS: t('actGroupSettings'), SECURITY: t('actGroupSecurity'), SYSTEM: t('actGroupSystem'),
}))
const vWHO_CLS = { ME: 'bg-brand-blue', PARTNER: 'bg-pink-600', SYSTEM: 'bg-slate-500' }

function when(sIso) {
  const d = new Date(sIso)
  return `${d.toLocaleDateString(sLOCALE, { day: '2-digit', month: 'short', year: 'numeric' })} ${d.toLocaleTimeString(sLOCALE, {
    hour: '2-digit',
    minute: '2-digit',
  })}`
}

function Who({ r }) {
  const sName = r.Who === 'SYSTEM' ? t('actSystem') : r.WhoName
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`avatar h-5 w-5 text-[9px] ${vWHO_CLS[r.Who]}`}>{r.Who === 'SYSTEM' ? '⚙' : (sName || '?').slice(0, 1).toUpperCase()}</span>
      {sName}
    </span>
  )
}

function DetailBtn({ r, sOpen, setOpen }) {
  if (!r.Detail) return null
  const bOpen = sOpen === r.Id
  return (
    <>
      <button type="button" onClick={() => setOpen(bOpen ? null : r.Id)} className="mt-0.5 block text-xs text-link hover:underline">
        {bOpen ? t('hideDetail') : t('detail')}
      </button>
      {bOpen && <pre className="mt-1 max-w-full overflow-x-auto rounded-lg bg-sunken p-2 text-[11px] whitespace-pre-wrap break-all text-body">{pretty(r.Detail)}</pre>}
    </>
  )
}
function pretty(s) {
  try {
    return JSON.stringify(JSON.parse(s), null, 1)
  } catch {
    return s
  }
}

export default function ActivityLog() {
  const [sWho, setWho] = useSticky('act.who', 'ALL')
  const [sGroup, setGroup] = useSticky('act.group', '')
  const [nDays, setDays] = useSticky('act.days', 30)
  const [sQuery, setQuery] = useState('')
  const [sQ, setQ] = useState('') // kata kunci yang dikirim (setelah jeda mengetik)
  const [nPage, setPage] = useState(1)
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [sOpen, setOpen] = useState(null)

  useEffect(() => {
    const id = setTimeout(() => setQ(sQuery.trim()), 350)
    return () => clearTimeout(id)
  }, [sQuery])
  useEffect(() => setPage(1), [sWho, sGroup, nDays, sQ])

  const load = useCallback(() => {
    const p = new URLSearchParams({ who: sWho, group: sGroup, days: String(nDays), q: sQ, page: String(nPage), size: String(nSIZE) })
    apiFetch(`/activity?${p}`)
      .then((d) => (setData(d), setError('')))
      .catch((e) => setError(e.message))
  }, [sWho, sGroup, nDays, sQ, nPage])
  useEffect(load, [load])
  useReloadOnLang(load)

  const nFrom = vData && vData.Total ? (vData.Page - 1) * vData.Size + 1 : 0
  const nTo = vData ? Math.min(vData.Total, vData.Page * vData.Size) : 0
  const nPages = vData ? Math.max(1, Math.ceil(vData.Total / vData.Size)) : 1

  return (
    <div className="space-y-3 text-sm">
      <Note className="text-xs text-muted">{t('actIntro')}</Note>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <select value={sWho} onChange={(e) => setWho(e.target.value)} className="input input-sm min-w-0 sm:w-auto" aria-label={t('actWho')}>
          <option value="ALL">{t('actWhoAll')}</option>
          <option value="ME">{t('actWhoMe')}</option>
          {vData?.HasPartner !== false && <option value="PARTNER">{t('actWhoPartner')}</option>}
          <option value="SYSTEM">{t('actSystem')}</option>
        </select>
        <select value={sGroup} onChange={(e) => setGroup(e.target.value)} className="input input-sm min-w-0 sm:w-auto" aria-label={t('actType')}>
          <option value="">{t('actAllTypes')}</option>
          {Object.keys(vGROUP).map((k) => (
            <option key={k} value={k}>
              {vGROUP[k]}
            </option>
          ))}
        </select>
        <select value={nDays} onChange={(e) => setDays(Number(e.target.value))} className="input input-sm min-w-0 sm:w-auto" aria-label={t('actRange')}>
          <option value={7}>{t('actLast7')}</option>
          <option value={30}>{t('actLast30')}</option>
          <option value={90}>{t('actLast90')}</option>
          <option value={0}>{t('actAllTime')}</option>
        </select>
        <label className="input input-sm col-span-2 flex min-w-0 flex-1 basis-40 items-center gap-2">
          <Icon sName="search" className="h-3.5 w-3.5 shrink-0 text-faint" />
          <input value={sQuery} onChange={(e) => setQuery(e.target.value)} placeholder={t('actSearch')} className="min-w-0 flex-1 bg-transparent outline-none" aria-label={t('actSearch')} />
        </label>
      </div>

      {sError && <p className="text-danger">{sError}</p>}
      {!vData && !sError && <p className="text-muted">{t('loading')}</p>}
      {vData && vData.Rows.length === 0 && <p className="rounded-xl bg-sunken p-4 text-center text-muted">{t('actEmpty')}</p>}

      {vData && vData.Rows.length > 0 && (
        <>
          {/* Laptop: tabel */}
          <div className="tbl-scroll hidden rounded-xl border border-line md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-heading">
                  <th className="px-3 py-2 font-semibold whitespace-nowrap">{t('actTime')}</th>
                  <th className="px-3 py-2 font-semibold">{t('actWho')}</th>
                  <th className="px-3 py-2 font-semibold">{t('actType')}</th>
                  <th className="px-3 py-2 font-semibold">{t('actWhat')}</th>
                </tr>
              </thead>
              <tbody>
                {vData.Rows.map((r) => (
                  <tr key={r.Id} className="border-t border-line align-top">
                    <td className="px-3 py-2 text-xs whitespace-nowrap text-muted">{when(r.Time)}</td>
                    <td className="px-3 py-2 text-xs">
                      <Who r={r} />
                    </td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap text-muted">{vGROUP[r.Group] ?? r.Group}</td>
                    <td className="px-3 py-2">
                      <span className="font-medium text-body">{r.Label}</span>
                      {r.Summary && <span className="block text-xs text-muted">{r.Summary}</span>}
                      <DetailBtn r={r} sOpen={sOpen} setOpen={setOpen} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* HP: kartu */}
          <ul className="space-y-2 md:hidden">
            {vData.Rows.map((r) => (
              <li key={r.Id} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted">
                  <Who r={r} />
                  <span>{when(r.Time)}</span>
                </div>
                <p className="mt-1 font-medium text-body">{r.Label}</p>
                {r.Summary && <p className="text-xs text-muted">{r.Summary}</p>}
                <p className="mt-0.5 text-[11px] text-faint">{vGROUP[r.Group] ?? r.Group}</p>
                <DetailBtn r={r} sOpen={sOpen} setOpen={setOpen} />
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-end gap-2 text-xs text-muted">
            <button type="button" className="btn btn-sm" disabled={nPage <= 1} onClick={() => setPage((n) => n - 1)} aria-label={t('previous')}>
              ‹
            </button>
            <span>{t('actRangeOf', { from: nFrom, to: nTo, total: vData.Total })}</span>
            <button type="button" className="btn btn-sm" disabled={nPage >= nPages} onClick={() => setPage((n) => n + 1)} aria-label={t('next')}>
              ›
            </button>
          </div>
        </>
      )}
    </div>
  )
}
