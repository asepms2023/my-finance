// Grafik Dashboard goal (Recharts, gaya sama dengan Overview). bFull = layar penuh: lebih tinggi + Brush bila panjang.
import { Area, Bar, BarChart, Brush, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { rp, short, vCOLOR } from '../../overview/chartFormat.js'
import { t } from '../../../i18n/index.js'

const vAXIS = { fontSize: 12, fill: vCOLOR.axis }
const legendText = (s) => <span className="text-xs text-muted">{s}</span>

function Tip({ active, payload, label, bShort }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-body">{label}</p>
      {payload
        .filter((p) => p.value != null && p.dataKey !== 'ShortArea')
        .map((p) => (
          <p key={p.dataKey} className="flex items-center gap-2 text-body">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1">{p.name}</span>
            <span className="font-semibold">{rp(p.value)}</span>
          </p>
        ))}
      {bShort && r.Short > 0 && <p className="mt-1 font-semibold text-danger">{t('dbShortAt', { v1: rp(r.Short) })}</p>}
    </div>
  )
}

// kumulatif jatuh tempo (oranye) vs dana (hijau, area). Oranye di atas hijau = kurang.
export function FlowChart({ aRows, bFull }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={aRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={vCOLOR.grid} />
        <XAxis dataKey="X" tick={vAXIS} tickLine={false} axisLine={{ stroke: vCOLOR.grid }} />
        <YAxis tickFormatter={short} tick={vAXIS} tickLine={false} axisLine={false} width={52} />
        <Tooltip content={<Tip bShort />} />
        <Legend iconType="square" iconSize={10} formatter={legendText} />
        <Area type="monotone" dataKey="Fund" name={t('dbFund')} stroke={vCOLOR.series1} strokeWidth={2} fill={vCOLOR.series1} fillOpacity={0.12} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="Due" name={t('dbDue')} stroke={vCOLOR.series2} strokeWidth={2} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="Sug" name={t('dbSugLine')} stroke={vCOLOR.compare} strokeWidth={1.5} strokeDasharray="2 4" dot={false} />
        {bFull && aRows.length > 8 && <Brush dataKey="X" height={28} stroke={vCOLOR.series1} travellerWidth={12} />}
      </ComposedChart>
    </ResponsiveContainer>
  )
}

// pembayaran per periode: tabungan goal vs uang bulanan (bertumpuk)
export function PayChart({ aRows, bFull }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={aRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke={vCOLOR.grid} />
        <XAxis dataKey="X" tick={vAXIS} tickLine={false} axisLine={{ stroke: vCOLOR.grid }} />
        <YAxis tickFormatter={short} tick={vAXIS} tickLine={false} axisLine={false} width={52} />
        <Tooltip cursor={{ fill: vCOLOR.cursor }} content={<Tip />} />
        <Legend iconType="square" iconSize={10} formatter={legendText} />
        <Bar dataKey="Goal" stackId="a" name={t('dbFromGoal')} fill={vCOLOR.series1} maxBarSize={40} />
        <Bar dataKey="Monthly" stackId="a" name={t('dbFromMonthly')} fill={vCOLOR.series2} radius={[4, 4, 0, 0]} maxBarSize={40} />
        {bFull && aRows.length > 8 && <Brush dataKey="X" height={28} stroke={vCOLOR.series1} travellerWidth={12} />}
      </BarChart>
    </ResponsiveContainer>
  )
}
