// Grafik Overview (Recharts). bFull = tampilan layar penuh: lebih tinggi, ada Brush untuk zoom & geser.
import { Bar, BarChart, Brush, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { rp, short, shortLabel, vCOLOR } from './chartFormat.js'
import { t } from '../../i18n/index.js'

const vAXIS = { fontSize: 12, fill: vCOLOR.axis }

function Tip({ active, payload, label, sTitle }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-body">{sTitle ? sTitle(label, payload) : label}</p>
      {payload
        .filter((p) => p.value != null)
        .map((p) => (
          <p key={p.dataKey} className="flex items-center gap-2 text-body">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1">{p.name}</span>
            <span className="font-semibold">{rp(p.value)}</span>
          </p>
        ))}
    </div>
  )
}

const legendText = (s) => <span className="text-xs text-muted">{s}</span>

export function IncomeExpenseChart({ aRows, bFull }) {
  const aData = aRows.map((r) => ({ ...r, X: shortLabel(r.Label) + (r.Running ? '*' : '') }))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={aData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke={vCOLOR.grid} />
        <XAxis dataKey="X" tick={vAXIS} tickLine={false} axisLine={{ stroke: vCOLOR.grid }} />
        <YAxis tickFormatter={short} tick={vAXIS} tickLine={false} axisLine={false} width={52} />
        <Tooltip cursor={{ fill: vCOLOR.cursor }} content={<Tip sTitle={(l, p) => `${p[0]?.payload?.Label || l}${p[0]?.payload?.Running ? t('runningSuffix') : ''}`} />} />
        <Legend iconType="square" iconSize={10} formatter={legendText} />
        <Bar dataKey="In" name={t('moneyIn')} fill={vCOLOR.series1} radius={[4, 4, 0, 0]} maxBarSize={36} />
        <Bar dataKey="Out" name={t('moneyOut')} fill={vCOLOR.series2} radius={[4, 4, 0, 0]} maxBarSize={36} />
        {bFull && aData.length > 6 && <Brush dataKey="X" height={28} stroke={vCOLOR.series1} travellerWidth={12} startIndex={Math.max(0, aData.length - 6)} />}
      </BarChart>
    </ResponsiveContainer>
  )
}

export function PaceChart({ vPace, bFull }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={vPace.Days} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={vCOLOR.grid} />
        <XAxis dataKey="Day" tick={vAXIS} tickLine={false} axisLine={{ stroke: vCOLOR.grid }} interval="preserveStartEnd" minTickGap={16} />
        <YAxis tickFormatter={short} tick={vAXIS} tickLine={false} axisLine={false} width={52} domain={[0, (dMax) => Math.max(dMax, Number(vPace.Cap) * 1.05)]} />
        <Tooltip content={<Tip sTitle={(l) => t('dayL', { l: l })} />} />
        <Legend iconType="plainline" formatter={legendText} />
        {Number(vPace.Cap) > 0 && <ReferenceLine y={Number(vPace.Cap)} stroke={vCOLOR.ref} strokeDasharray="6 4" label={{ value: t('capV1', { v1: short(vPace.Cap) }), position: 'insideTopLeft', fontSize: 11, fill: vCOLOR.ref }} />}
        <ReferenceLine x={vPace.Today} stroke={vCOLOR.grid} label={{ value: t('todayWord'), position: 'top', fontSize: 11, fill: vCOLOR.axis }} />
        {vPace.HasLast && <Line dataKey="Last" name={t('lastPeriod')} stroke={vCOLOR.compare} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls={false} />}
        <Line dataKey="This" name={t('thisPeriod2')} stroke={vCOLOR.series1} strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} connectNulls={false} />
        {bFull && <Brush dataKey="Day" height={28} stroke={vCOLOR.series1} travellerWidth={12} />}
      </LineChart>
    </ResponsiveContainer>
  )
}

export function CategoryChart({ aCats, sCompare, bFull }) {
  const aData = (bFull ? aCats : aCats.slice(0, 5)).map((c) => ({ ...c, Last: sCompare === 'full' ? c.LastFull : c.LastSameDay }))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={aData} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }} barGap={2} barCategoryGap="24%">
        <CartesianGrid horizontal={false} stroke={vCOLOR.grid} />
        <XAxis type="number" tickFormatter={short} tick={vAXIS} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="Category" tick={vAXIS} tickLine={false} axisLine={false} width={bFull ? 130 : 104} />
        <Tooltip cursor={{ fill: vCOLOR.cursor }} content={<Tip />} />
        <Legend iconType="square" iconSize={10} formatter={legendText} />
        <Bar dataKey="This" name={t('thisPeriod2')} fill={vCOLOR.series1} radius={[0, 4, 4, 0]} maxBarSize={18} />
        <Bar dataKey="Last" name={sCompare === 'full' ? t('lastPeriodFull') : t('lastPeriodSameDays')} fill={vCOLOR.compare} radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function DebtChart({ aRows }) {
  const aData = aRows.map((r) => ({ ...r, X: shortLabel(r.Label) }))
  const nCeil = aRows[0]?.Ceiling != null ? Number(aRows[0].Ceiling) : null
  return (
    <div className="flex h-full flex-col">
    <div className="min-h-0 flex-1">
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={aData} margin={{ top: 16, right: 12, left: 0, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid vertical={false} stroke={vCOLOR.grid} />
        <XAxis dataKey="X" tick={vAXIS} tickLine={false} axisLine={{ stroke: vCOLOR.grid }} />
        <YAxis tickFormatter={short} tick={vAXIS} tickLine={false} axisLine={false} width={52} domain={[0, (dMax) => Math.max(dMax, (nCeil ?? 0) * 1.1)]} />
        <Tooltip
          cursor={{ fill: vCOLOR.cursor }}
          content={<Tip sTitle={(l, p) => `${p[0]?.payload?.Label || l}${p[0]?.payload?.Ending?.length ? t('paidOffV1', { v1: p[0].payload.Ending.join(', ') }) : ''}`} />}
        />
        {nCeil != null && <ReferenceLine y={nCeil} stroke={vCOLOR.ref} strokeDasharray="6 4" />}
        <Bar dataKey="Debt" name={t('installments')} fill={vCOLOR.series1} radius={[4, 4, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
    </div>
    <p className="flex flex-wrap justify-center gap-x-4 pt-1 text-xs text-muted">
      <span>
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: vCOLOR.series1 }} />
        {t('installments')}
      </span>
      {nCeil != null && <span>{t('debtCeiling2')} {rp(nCeil)} {t('mostYouCanAffordMonth')}</span>}
    </p>
    </div>
  )
}

// Tren uang: Total & Net per akhir periode (snapshot Period Closing) + titik "Now"
export function WealthChart({ aRows, bFull }) {
  if (!aRows.length)
    return <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">{t('showsAfterYourFirstPeriodClosing')}</p>
  const aData = aRows.map((r) => ({ ...r, X: r.Running ? t('now') : shortLabel(r.Label) }))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={aData} margin={{ top: 12, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={vCOLOR.grid} />
        <XAxis dataKey="X" tick={vAXIS} tickLine={false} axisLine={{ stroke: vCOLOR.grid }} interval="preserveStartEnd" />
        <YAxis tickFormatter={short} tick={vAXIS} tickLine={false} axisLine={false} width={52} domain={['auto', 'auto']} />
        <Tooltip content={<Tip sTitle={(l, p) => (p[0]?.payload?.Running ? t('nowNotClosedYet') : t('endOfV1', { v1: p[0]?.payload?.Label || l }))} />} />
        <Legend iconType="plainline" formatter={legendText} />
        <Line dataKey="Total" name={t('totalMoney')} stroke={vCOLOR.series1} strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
        <Line dataKey="Net" name={t('netAfterDebt')} stroke={vCOLOR.series2} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        {bFull && aData.length > 8 && <Brush dataKey="X" height={28} stroke={vCOLOR.series1} travellerWidth={12} />}
      </LineChart>
    </ResponsiveContainer>
  )
}
