// Uang kita: Total Kita, per orang, Net, rincian uang bebas, dana darurat
import { Link } from 'react-router-dom'
import { rp } from './chartFormat.js'
import InfoTip from '../../shared/InfoTip.jsx'
import { initials } from '../../shared/initials.js'

function Line({ sLabel, nValue, sSign = '', bTotal }) {
  return (
    <p className={`flex gap-3 py-1 ${bTotal ? 'mt-1 border-t border-line pt-2 font-semibold text-heading' : 'text-muted'}`}>
      <span className="flex-1">{sLabel}</span>
      <span className="whitespace-nowrap">
        {sSign}
        {rp(nValue)}
      </span>
    </p>
  )
}

// Perubahan total uang: M-1 = tanggal yang sama bulan lalu (angka utama); D-1 & D-7 info kecil.
// Arahkan kursor (laptop) / ketuk (HP) untuk melihat tanggal pembanding.
const fmtShort = (sIso) => new Date(`${sIso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })

function Delta({ v, sLabel, bPct }) {
  const n = Number(v.Amount)
  const sCls = n > 0 ? 'text-success' : n < 0 ? 'text-danger' : 'text-muted'
  return (
    <span className={sCls}>
      {n > 0 ? '▲' : n < 0 ? '▼' : '='} {rp(Math.abs(n))}
      {bPct && v.Pct != null && ` (${Number(v.Pct) > 0 ? '+' : ''}${v.Pct}%)`} vs{' '}
      <InfoTip sTitle={`${sLabel}: compared with ${fmtShort(v.Date)}`} aLines={[`Change of your total money since ${fmtShort(v.Date)}.`]}>
        {sLabel}
      </InfoTip>
    </span>
  )
}

function ChangeLines({ c }) {
  if (!c) return null
  const aShort = [c.D1 && [c.D1, 'D-1'], c.D7 && [c.D7, 'D-7']].filter(Boolean)
  return (
    <div className="mt-0.5 space-y-0.5 text-xs">
      {c.M1 ? (
        <p>
          <Delta v={c.M1} sLabel="M-1" bPct />
        </p>
      ) : (
        <p className="text-faint">M-1 shows one month after go-live</p>
      )}
      {aShort.length > 0 && (
        <p className="flex flex-wrap gap-x-2 opacity-80">
          {aShort.map(([v, s]) => (
            <Delta key={s} v={v} sLabel={s} />
          ))}
        </p>
      )}
    </div>
  )
}

// dana darurat (milik saya / berdua) – target N bulan pengeluaran wajib
function EmergencyBox({ sTitle, v, sBar = 'bg-accent' }) {
  if (!v) return null
  if (v.Status === 'NO_DATA') return <p className="rounded-xl bg-sunken p-3 text-xs text-muted">{sTitle}: needs 1 complete period of data.</p>
  const nMonths = v.Months != null ? Number(v.Months) : null
  const nGoal = v.TargetMonths || 6
  const bOk = v.Status === 'OK'
  const sMonths = nMonths != null ? nMonths.toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '–'
  return (
    <div>
      <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted">
        <span className="font-semibold text-body">{sTitle}</span>
        <span>
          <b className="text-ink">{rp(v.Balance)}</b> / {rp(v.Target)} ·{' '}
          <span className={bOk ? 'text-success' : 'text-warning'}>
            {sMonths} of {nGoal} mo
          </span>
        </span>
      </p>
      <div className="bar-track mt-2">
        <div className={`h-full rounded-full ${bOk ? 'bg-success' : sBar}`} style={{ width: `${Math.min(100, ((nMonths ?? 0) / nGoal) * 100)}%` }} />
      </div>
      <p className="mt-1 text-xs text-faint">
        {v.Gap > 0 && `short ${rp(v.Gap)} · `}
        {v.Monthly != null && `1 month = ${rp(v.Monthly)} (spending + installments) · `}
        <Link to="/savings" className="link">
          Savings Goals
        </Link>
      </p>
    </div>
  )
}

export default function MoneyCard({ m, vEF, vEFKita }) {
  return (
    <section className="card card-pad">
      <p className="eyebrow">
        Our money <span className="font-normal tracking-normal normal-case">· today vs a month ago</span>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="tile col-span-2 lg:col-span-1">
          <p className="text-xs text-muted">Total Kita</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{rp(m.TotalKita)}</p>
          <ChangeLines c={m.Change} />
        </div>
        {m.People.map((p, i) => (
          <div key={p.Name} className="tile">
            <p className="flex items-center gap-2 text-xs text-muted">
              <span className={`avatar h-5 w-5 text-[9px] ${i ? 'bg-pink-600' : 'bg-brand-blue'}`}>{initials(p.Name)}</span>
              {p.Name}
            </p>
            <p className="mt-1 text-lg font-bold tracking-tight text-ink">{rp(p.Total)}</p>
            {p.Change && (
              <p className="text-xs">
                <Delta v={p.Change} sLabel="M-1" />
              </p>
            )}
            {p.Debt > 0 && <p className="text-xs text-muted">net {rp(p.Net)}</p>}
          </div>
        ))}
        <div className="tile">
          <p className="text-xs text-muted">Net Kita</p>
          <p className={`mt-1 text-lg font-bold tracking-tight ${Number(m.NetKita) < 0 ? 'text-danger' : 'text-ink'}`}>{rp(m.NetKita)}</p>
          <p className="text-xs text-muted">after installments &amp; card bills</p>
        </div>
      </div>

      <div className="mt-5 grid gap-6 text-sm lg:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold text-body">My free cash</p>
          <Line sLabel="My wallets" nValue={m.Mine.Wallets} />
          <Line sLabel="kept for savings goals" nValue={m.Mine.Goals} sSign="− " />
          <Line sLabel="installment bills due this period" nValue={m.Mine.Bills} sSign="− " />
          {m.Mine.CardDebt > 0 && <Line sLabel="credit card bills" nValue={m.Mine.CardDebt} sSign="− " />}
          <Line sLabel="Free cash" nValue={m.Mine.FreeCash} bTotal />
        </div>
        <div className="space-y-4">
          <EmergencyBox sTitle="My emergency fund" v={vEF} />
          {vEFKita && <EmergencyBox sTitle="Our emergency fund" v={vEFKita} sBar="bg-brand-blue" />}
        </div>
      </div>
    </section>
  )
}
