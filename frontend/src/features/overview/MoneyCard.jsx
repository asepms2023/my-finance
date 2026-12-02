// ③ Uang kita: Total Kita, per orang, Net, rincian uang bebas, dana darurat
import { Link } from 'react-router-dom'
import { rp } from './chartFormat.js'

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

// kotak dana darurat (milik saya / berdua) – target 3 bulan pengeluaran rutin
function EmergencyBox({ sTitle, v }) {
  if (!v) return null
  if (v.Status === 'NO_DATA')
    return <p className="rounded-xl bg-surface p-3 text-xs text-slate-500">{sTitle}: needs 1 complete period of data.</p>
  const nMonths = v.Months != null ? Number(v.Months) : null
  const bOk = v.Status === 'OK'
  return (
    <div className={`rounded-xl p-3 ${bOk ? 'bg-green-50' : 'bg-amber-50'}`}>
      <p className={`font-semibold ${bOk ? 'text-success' : 'text-warning'}`}>
        {sTitle}: {nMonths != null ? nMonths.toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '–'} of 3 months
      </p>
      <div className="my-2 h-2 overflow-hidden rounded-full bg-white">
        <div className={`h-full ${bOk ? 'bg-success' : 'bg-warning'}`} style={{ width: `${Math.min(100, ((nMonths ?? 0) / 3) * 100)}%` }} />
      </div>
      <p className="text-xs text-slate-600">
        {rp(v.Balance)} of {rp(v.Target)}
        {v.Gap > 0 && ` · short ${rp(v.Gap)}`} · <Link to="/savings" className="text-accent">Savings Goals</Link>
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
          {m.ChangeKita != null ? (
            <p className={`text-xs ${m.ChangeKita >= 0 ? 'text-success' : 'text-danger'}`}>
              {m.ChangeKita >= 0 ? '▲' : '▼'} {rp(Math.abs(m.ChangeKita))} ({m.ChangePct}%) vs last period
            </p>
          ) : (
            <p className="text-xs text-slate-400">change shows after the first Period Closing</p>
          )}
        </div>
        {m.People.map((p) => (
          <div key={p.Name}>
            <p className="text-sm text-slate-500">{p.Name}</p>
            <p className="text-lg font-semibold">{rp(p.Total)}</p>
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
