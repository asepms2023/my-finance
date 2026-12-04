// ③ Uang kita: Total Kita, per orang, Net, rincian uang bebas, dana darurat
import { Link } from 'react-router-dom'
import { rp } from './chartFormat.js'
import InfoTip from '../../shared/InfoTip.jsx'

function Line({ sLabel, nValue, sSign = '', bTotal }) {
  return (
    <p className={`flex gap-3 py-1 ${bTotal ? 'border-t border-slate-200 font-semibold text-primary' : 'text-slate-600'}`}>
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
  const sCls = n > 0 ? 'text-success' : n < 0 ? 'text-danger' : 'text-slate-500'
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
        <p className="text-slate-400">M-1 shows one month after go-live</p>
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

// kotak dana darurat (milik saya / berdua) – target 3 bulan pengeluaran rutin
function EmergencyBox({ sTitle, v }) {
  if (!v) return null
  if (v.Status === 'NO_DATA')
    return <p className="rounded-xl bg-surface p-3 text-xs text-slate-500">{sTitle}: needs 1 complete period of data.</p>
  const nMonths = v.Months != null ? Number(v.Months) : null
  const nGoal = v.TargetMonths || 6
  const bOk = v.Status === 'OK'
  return (
    <div className={`rounded-xl p-3 ${bOk ? 'bg-green-50' : 'bg-amber-50'}`}>
      <p className={`font-semibold ${bOk ? 'text-success' : 'text-warning'}`}>
        {sTitle}: {nMonths != null ? nMonths.toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '–'} of {nGoal} months
      </p>
      <div className="my-2 h-2 overflow-hidden rounded-full bg-white">
        <div className={`h-full ${bOk ? 'bg-success' : 'bg-warning'}`} style={{ width: `${Math.min(100, ((nMonths ?? 0) / nGoal) * 100)}%` }} />
      </div>
      <p className="text-xs text-slate-600">
        {rp(v.Balance)} of {rp(v.Target)}
        {v.Gap > 0 && ` · short ${rp(v.Gap)}`} · <Link to="/savings" className="text-accent">Savings Goals</Link>
        {v.Monthly != null && <span className="block text-slate-500">1 month = {rp(v.Monthly)} (spending + installments)</span>}
      </p>
    </div>
  )
}

export default function MoneyCard({ m, vEF, vEFKita }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">③ Our money</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="col-span-2 sm:col-span-1">
          <p className="text-sm text-slate-500">Total Kita</p>
          <p className="text-2xl font-bold text-primary">{rp(m.TotalKita)}</p>
          <ChangeLines c={m.Change} />
        </div>
        {m.People.map((p) => (
          <div key={p.Name}>
            <p className="text-sm text-slate-500">{p.Name}</p>
            <p className="text-lg font-semibold">{rp(p.Total)}</p>
            {p.Change && (
              <p className="text-xs">
                <Delta v={p.Change} sLabel="M-1" />
              </p>
            )}
            {p.Debt > 0 && <p className="text-xs text-slate-500">net {rp(p.Net)}</p>}
          </div>
        ))}
        <div>
          <p className="text-sm text-slate-500">Net Kita</p>
          <p className="text-lg font-semibold">{rp(m.NetKita)}</p>
          <p className="text-xs text-slate-500">after installments &amp; card bills</p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold text-slate-500">My free cash</p>
          <Line sLabel="My wallets" nValue={m.Mine.Wallets} />
          <Line sLabel="kept for savings goals" nValue={m.Mine.Goals} sSign="− " />
          <Line sLabel="installment bills due this period" nValue={m.Mine.Bills} sSign="− " />
          {m.Mine.CardDebt > 0 && <Line sLabel="credit card bills" nValue={m.Mine.CardDebt} sSign="− " />}
          <Line sLabel="Free cash" nValue={m.Mine.FreeCash} bTotal />
        </div>
        <div className="space-y-3">
          <EmergencyBox sTitle="My emergency fund" v={vEF} />
          {vEFKita && <EmergencyBox sTitle="Our emergency fund" v={vEFKita} />}
        </div>
      </div>
    </section>
  )
}
