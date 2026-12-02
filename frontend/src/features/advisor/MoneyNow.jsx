// Rincian "uang saya sekarang" langkah demi langkah, agar angka di Wallets, Advisor & Budgets mudah dipahami
import { Link } from 'react-router-dom'
import { formatRp } from '../../shared/money.js'

const fmt = (n) => formatRp(n == null ? n : Math.round(Number(n)))

function Row({ sLabel, sHint, nValue, sSign, bTotal }) {
  return (
    <div className={`flex items-baseline gap-3 py-1.5 ${bTotal ? 'border-t border-slate-200 font-semibold text-primary' : ''}`}>
      <span className="flex-1">
        {sLabel}
        {sHint && <span className="block text-xs font-normal text-slate-500">{sHint}</span>}
      </span>
      <span className="text-right whitespace-nowrap">
        {sSign}
        {fmt(nValue)}
      </span>
    </div>
  )
}

export default function MoneyNow({ m, nPlanLeft }) {
  if (!m) return null
  return (
    <section className="rounded-2xl bg-white p-5 text-sm shadow-sm">
      <h3 className="mb-1 text-base font-semibold text-primary">Your money right now</h3>
      <Row sLabel="All your wallets" sHint={<Link to="/wallets" className="text-accent hover:underline">cash + bank / e-wallet (Wallets)</Link>} nValue={m.Wallets} />
      <Row sLabel="Kept for savings goals" sHint="money labelled for goals" nValue={m.Goals} sSign="− " />
      <Row sLabel="Free in your wallets" nValue={m.FreeInWallets} bTotal />
      <Row sLabel="Installment bills due this period" sHint="not paid yet, including overdue" nValue={m.Bills} sSign="− " />
      {m.CardDebt > 0 && <Row sLabel="Credit card bills" nValue={m.CardDebt} sSign="− " />}
      <Row sLabel="Free cash" sHint="what the what-if uses when monthly income is not enough" nValue={m.FreeCash} bTotal />
      {m.LaterBills > 0 && (
        <p className="mt-2 rounded-lg bg-surface p-2 text-xs text-slate-600">
          Installments in later periods: <b>{fmt(m.LaterBills)}</b>. Not deducted here: they are paid from future income and are
          already counted in the safe limit (and in Net on the Overview).
        </p>
      )}
      {nPlanLeft != null && (
        <p className="mt-2 rounded-lg bg-surface p-2 text-xs text-slate-600">
          Different number, different question: this period&apos;s plan in{' '}
          <Link to="/budgets" className="text-accent hover:underline">
            Budgets
          </Link>{' '}
          still has <b>{fmt(nPlanLeft)}</b> left. That counts only this period&apos;s income and spending, not money you already had before.
        </p>
      )}
    </section>
  )
}
