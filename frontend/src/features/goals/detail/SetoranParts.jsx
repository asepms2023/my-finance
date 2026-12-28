// =========================
// SETORAN - bagian kecil: kartu ringkasan, daftar jatuh tempo per periode, status, rincian sisa berjalan
// Dipecah dari SetoranTab.jsx (< 350 baris per file)
// =========================
import { Calc, InfoIcon } from '../../../shared/Explain.jsx'
import { fmtDate } from '../../../shared/dates.js'
import { formatRp } from '../../../shared/money.js'
import { t } from '../../../i18n/index.js'

export const vSRC = { TERM: 'stSrcTerm', AGENDA: 'stSrcAgenda', NODATE: 'stSrcNoDate', UNALLOC: 'stSrcUnalloc' }

export function Card({ sTitle, sValue, sTone = '', children }) {
  return (
    <div className="card min-w-0 flex-1 basis-48 px-4 py-3">
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{sTitle}</p>
      <p className={`mt-1 text-base font-bold tabular-nums sm:text-lg ${sTone || 'text-heading'}`}>{sValue}</p>
      <div className="text-xs text-muted">{children}</div>
    </div>
  )
}

// nama item = tautan ke item itu di tab Anggaran (pindah tab, jalur dibuka, baris disorot)
export function ItemLink({ i, onGo }) {
  return (
    <button
      type="button"
      onClick={() => onGo(i.ItemId)}
      title={i.Path}
      className={`cursor-pointer text-left underline decoration-dotted underline-offset-2 hover:decoration-solid ${i.Late ? 'font-semibold text-danger' : 'text-link'}`}
    >
      {i.Name}
    </button>
  )
}

export function DueItems({ aItems, onGo }) {
  return (
    <ul className="space-y-0.5">
      {aItems.map((i) => (
        <li key={i.Key} className="leading-snug">
          <ItemLink i={i} onGo={onGo} />{' '}
          <span className="tabular-nums">{formatRp(i.Amount)}</span>
          <span className="ml-1 text-[11px] text-muted">
            {i.Date ? `${fmtDate(i.Date)} · ` : ''}
            {i.Late ? t('stLateMoved') : t(vSRC[i.Source])}
          </span>
        </li>
      ))}
    </ul>
  )
}

// ringkas: jumlah item + total, 2 terbesar; "Lihat detail" membuka semuanya
export function DueList({ r, bOpen, onToggle, onGo }) {
  if (!r.Items.length) return <span className="text-faint">—</span>
  const aTop = [...r.Items].sort((a, b) => b.Amount - a.Amount).slice(0, 2)
  const bMore = r.Items.length > 2
  const nLate = r.Items.filter((i) => i.Late).length
  return (
    <div>
      <p className="font-semibold text-body">
        {t('stDueCount', { n: r.Items.length, v1: formatRp(r.Due) })}
        {nLate > 0 && <span className="ml-1 text-danger">· {t('stLateN', { n: nLate })}</span>}
      </p>
      {bOpen || !bMore ? (
        <DueItems aItems={r.Items} onGo={onGo} />
      ) : (
        <p className="text-muted">
          {aTop.map((i) => (
            <span key={i.Key}>
              <ItemLink i={i} onGo={onGo} /> {formatRp(i.Amount)} ·{' '}
            </span>
          ))}
          {t('stAndMore', { n: r.Items.length - 2 })}
        </p>
      )}
      {bMore && (
        <button type="button" className="mt-0.5 cursor-pointer font-semibold text-link hover:underline" onClick={onToggle} aria-expanded={bOpen}>
          {bOpen ? t('stHideDetail') : t('stSeeDetail', { n: r.Items.length })}
        </button>
      )}
    </div>
  )
}

export function Status({ r }) {
  if (r.Running < 0) return <span className="font-semibold text-danger">{t('stShort', { v1: formatRp(-r.Running) })}</span>
  return <span className="text-success">{t('stSafe')}</span>
}

// ⓘ Sisa berjalan: penjelasan + contoh hitungan dari periode pertama yang punya jatuh tempo
export function RunTip({ aRows }) {
  const i = Math.max(0, aRows.findIndex((r) => Number(r.Due) > 0))
  const r = aRows[i]
  if (!r) return null
  const nPrev = i === 0 ? Number(r.Start ?? 0) : Number(aRows[i - 1].Running)
  return (
    <InfoIcon sTitle={t('stRunning')}>
      <Calc
        sMeaning={t('stRunMeaning')}
        sNote={t('stFormula')}
        aRows={[
          { sLabel: i === 0 ? t('stRunStart') : t('stRunPrev', { period: aRows[i - 1].Label }), nValue: nPrev },
          { sSign: '+', sLabel: t('stRunPlan', { period: r.Label }), nValue: Number(r.Funds) - nPrev },
          { sLabel: t('stFunds'), nValue: r.Funds },
          { sSign: '−', sLabel: t('stRunDue', { period: r.Label }), nValue: r.Due },
        ]}
        vTotal={{ sLabel: `${t('stRunning')} · ${r.Label}`, nValue: r.Running, bWarn: Number(r.Running) < 0 }}
        aUsed={[{ sLabel: t('stRunUsed') }]}
      />
    </InfoIcon>
  )
}
