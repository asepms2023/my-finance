// =========================
// DETAIL ITEM / POS (dipakai Kartu v2 & Pohon v2)
// Bagian: Jatuh tempo berikutnya · Pembagian per orang · Jadwal bayar · Pembayaran · Agenda / Rincian
// Tiap bagian bisa dibuka-tutup sendiri; keadaannya diingat sampai logout (useSticky).
// =========================
import { useNavigate } from 'react-router-dom'
import { fmtDate } from '../../../shared/dates.js'
import { formatRp } from '../../../shared/money.js'
import { useSticky } from '../../../shared/sticky.js'
import { sLOCALE, t } from '../../../i18n/index.js'
import PaymentList from './PaymentList.jsx'

const aPERSON = ['#3b82f6', '#14b8a6']
const initials = (s) =>
  String(s || '?')
    .split(/\s+/)
    .filter((x) => x.length > 1 || /[A-Z]/.test(x))
    .slice(-2)
    .map((x) => x[0].toUpperCase())
    .join('') || '?'
const dm = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString(sLOCALE, { day: 'numeric', month: 'short', timeZone: 'UTC' })

function termPill(x) {
  if (x.Status === 'Paid') return ['bg-success-soft text-success', t('payPaid')]
  if (x.Late) return ['bg-danger-soft text-danger', x.DaysLeft === -1 ? t('agLateOne') : t('agLateN', { n: -x.DaysLeft })]
  if (x.DaysLeft <= 7) return ['bg-warning-soft text-warning', x.DaysLeft === 0 ? t('agToday') : t('termDueIn', { n: x.DaysLeft })]
  if (x.Status === 'Partial') return ['bg-warning-soft text-warning', t('payPartial')]
  return ['bg-sunken text-muted', t('payNone')]
}
const Pill = ({ a }) => <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${a[0]}`}>{a[1]}</span>

// Satu bagian yang bisa dibuka-tutup (judul warna aksen)
export function Sec({ sKey, sTitle, sAside, bDefault = true, bBand = false, children }) {
  const [bOpen, setOpen] = useSticky(sKey, bDefault)
  return (
    <div className={bBand ? '' : 'border-t border-line'}>
      <div className={`flex items-center gap-2 px-4 py-2 ${bBand ? 'card-head' : ''}`}>
        <button type="button" className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-xs font-bold text-link" aria-expanded={bOpen} onClick={() => setOpen(!bOpen)}>
          <span className="w-3 text-[10px]">{bOpen ? '▾' : '▸'}</span>
          <span className="truncate">{sTitle}</span>
        </button>
        {sAside && <span className="shrink-0 text-xs text-muted">{sAside}</span>}
      </div>
      {bOpen && <div className="px-4 pb-3">{children}</div>}
    </div>
  )
}

// Kotak kuning: termin berikutnya + tombol bayar
export function NextDue({ v, bCanEdit, onPay }) {
  const x = v.NextTerm
  if (!x) return null
  const bLate = x.Late
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${bLate ? 'border-danger/30 bg-danger-soft' : 'border-warning/30 bg-warning-soft'}`}>
      <div className={`min-w-0 text-xs ${bLate ? 'text-danger' : 'text-warning'}`}>
        <p className="font-bold">{t('termNextTitle')}</p>
        <p>
          {x.Name} · <b>{formatRp(x.Amount)}</b> · {fmtDate(x.Due)}
        </p>
        <span className="mt-1 inline-block">
          <Pill a={termPill({ ...x, Status: 'None' })} />
        </span>
      </div>
      {bCanEdit && v.Status !== 'CANCELLED' && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onPay(v, x.Amount, `${x.Name} · ${v.Name}`)}>
          {t('termPayThis')}
        </button>
      )}
    </div>
  )
}

export function ShareRows({ v }) {
  const aPP = (v.PerPerson || []).filter((p) => p.Pct > 0 || p.Paid > 0)
  return (
    <div className="space-y-2.5">
      {aPP.map((p) => {
        const i = v.PerPerson.indexOf(p)
        const nPct = p.Share > 0 ? Math.min(100, (p.Paid / p.Share) * 100) : 0
        return (
          <div key={p.UserId} className="text-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: aPERSON[i % 2] }}>
                  {initials(p.Name)}
                </span>
                <span className="truncate font-semibold text-ink">
                  {p.Name}
                  {aPP.length > 1 && <span className="font-normal text-muted"> · {p.Pct}%</span>}
                </span>
              </span>
              <span className="text-muted tabular-nums">
                <b className="text-ink">{formatRp(p.Paid)}</b> / {formatRp(p.Share)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken">
              <div className="h-full rounded-full" style={{ width: `${nPct}%`, background: aPERSON[i % 2] }} />
            </div>
            <p className="mt-0.5 text-muted">
              {t('ppLeft')} <b className={p.Remaining > 0 ? 'text-ink' : 'text-success'}>{formatRp(p.Remaining)}</b>
              {p.Remaining > 0 && v.Remaining <= 0 && ` · ${t('ppCoveredByOther')}`}
            </p>
          </div>
        )
      })}
    </div>
  )
}

export function TermRows({ v, bCanEdit, onPay }) {
  return (
    <div className="space-y-2.5">
      {v.TermsOver && <p className="rounded-lg bg-warning-soft px-2.5 py-1.5 text-xs text-warning">⚠ {t('termsOverNote')}</p>}
      {v.Terms.map((x) => (
        <div key={x.No} className="flex items-start justify-between gap-2 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-ink">
              {x.No}. {x.Name} · {formatRp(x.Amount)}
              {x.Mode === 'PCT' && <span className="font-normal text-muted"> ({x.Value}%)</span>}
            </p>
            <p className="text-muted">
              {fmtDate(x.Due)}
              {x.Paid > 0 && x.Status !== 'Paid' && ` · ${t('ppPaid')} ${formatRp(x.Paid)} · ${t('ppLeft')} ${formatRp(x.Remaining)}`}
            </p>
            {bCanEdit && x.Status !== 'Paid' && v.Status !== 'CANCELLED' && (
              <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => onPay(v, x.Remaining, `${x.Name} · ${v.Name}`)}>
                {t('termPayThis')}
              </button>
            )}
          </div>
          <Pill a={termPill(x)} />
        </div>
      ))}
    </div>
  )
}

export function AgendaChecks({ v, vData, bWide }) {
  const navigate = useNavigate()
  // ke tab Persiapan, langsung ke baris agendanya (disorot); tanpa id -> agenda berikutnya yang belum selesai
  const go = (a) => {
    const vA = a || v.Agendas.find((x) => !x.Done) || v.Agendas[0]
    navigate(`/savings/${vData.GoalId}?tab=prep${vA?.AgendaId ? `&focus=agenda-a${vA.AgendaId}` : ''}&n=${Date.now()}`)
  }
  return (
    <div>
      <div className={`grid gap-x-4 gap-y-1 text-xs ${bWide ? 'sm:grid-cols-2' : ''}`}>
        {v.Agendas.map((a, i) => (
          <span key={i} className={a.Done ? 'text-faint' : 'text-body'}>
            <span className={a.Done ? 'text-success' : 'text-faint'}>{a.Done ? '✓' : '○'}</span>{' '}
            {vData.EventDate ? (
              <button type="button" onClick={() => go(a)} className={`cursor-pointer text-left hover:text-link hover:underline ${a.Done ? 'line-through' : ''}`}>
                {a.Title}
              </button>
            ) : (
              <span className={a.Done ? 'line-through' : ''}>{a.Title}</span>
            )}
            {!a.Done && <span className="text-muted"> · {dm(a.Target)}</span>}
          </span>
        ))}
      </div>
      {vData.EventDate && (
        <button type="button" className="mt-1.5 cursor-pointer text-xs font-semibold text-link hover:underline" onClick={() => go(null)}>
          {t('agSeeInPrep')} →
        </button>
      )}
    </div>
  )
}

// Semua bagian detail untuk satu item / pos tanpa rincian
// bCompact (detail di kartu ringkas): Jadwal bayar terbuka, Pembagian / Pembayaran / Agenda tertutup
export function DetailSections({ v, vData, bCanEdit, bPhone, bWide, onPay, onTerms, onChanged, sPrefix, bCompact = false }) {
  const k = (s) => `goal.${vData.GoalId}.sec.${sPrefix}.${v.ItemId}.${s}`
  const aPP = (v.PerPerson || []).filter((p) => p.Pct > 0 || p.Paid > 0)
  const nDone = (v.Agendas || []).filter((a) => a.Done).length
  const vNext = (v.Agendas || []).find((a) => !a.Done)
  return (
    <>
      {aPP.length > 1 && (
        <Sec sKey={k('share')} sTitle={t('secShare', { who: aPP.map((p) => p.Pct).join('/') })} sAside={`${t('ppLeft')} ${formatRp(v.Remaining)}`} bDefault={!bCompact}>
          <ShareRows v={v} />
        </Sec>
      )}
      {v.Terms?.length > 0 && (
        <Sec
          sKey={k('terms')}
          sTitle={t('secTerms', { n: v.Terms.length })}
          sAside={
            bCanEdit && onTerms ? (
              <button type="button" className="cursor-pointer font-semibold text-link hover:underline" onClick={() => onTerms(v)}>{t('termsEdit')}</button>
            ) : null
          }
        >
          <TermRows v={v} bCanEdit={bCanEdit} onPay={onPay} />
        </Sec>
      )}
      {v.Payments.length > 0 && (
        <Sec sKey={k('pays')} sTitle={t('secPays', { n: v.Payments.length })} sAside={formatRp(v.Payments.reduce((s, p) => s + p.Amount, 0))} bDefault={false}>
          <PaymentList aPays={v.Payments} bCanEdit={vData.CanEdit} onChanged={onChanged} sKey={`g${vData.GoalId}i${v.ItemId}`} bOpenList />
        </Sec>
      )}
      {v.Agendas?.length > 0 && (
        <Sec
          sKey={k('agenda')}
          sTitle={t('secAgenda', { done: nDone, total: v.Agendas.length })}
          sAside={vNext ? `${t('agNextShort')} ${dm(vNext.Target)}` : null}
          bDefault={!bPhone && !bCompact}
        >
          <AgendaChecks v={v} vData={vData} bWide={bWide} />
        </Sec>
      )}
    </>
  )
}
