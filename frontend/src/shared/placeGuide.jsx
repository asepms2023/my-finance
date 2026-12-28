// =========================
// "TARUH DI MANA?" - panduan singkat di form Installments, Transaksi berulang, dan Savings Goals,
// supaya satu kewajiban tidak dicatat di dua menu (rumus batas belanja, saldo & PayLater Advisor jadi dobel).
// + cek kemiripan sebelum menyimpan (peringatan, tetap boleh disimpan).
// =========================
import { Link } from 'react-router-dom'
import { apiFetch } from './api.service.js'
import { Note } from './Explain.jsx'
import { formatRp } from './money.js'
import { t } from '../i18n/index.js'

const aPLACES = [
  ['INSTALL', '/installments', 'placeInstall', 'placeCatInstall'],
  ['RECUR', '/transactions?recurring=1', 'placeRecur', 'placeCatRecur'],
  ['GOAL', '/savings', 'placeGoal', 'placeCatGoal'],
]

export function WhereToPut({ sHere }) {
  return (
    <Note className="text-xs text-muted" sTitle={t('placeTitle')}>
      <ul className="mt-1 space-y-1">
        {aPLACES.map(([k, sPath, sKey, sCat]) => (
          <li key={k}>
            {k === sHere ? <b className="font-semibold text-body">{t(sKey)}</b> : t(sKey)}{' '}
            {k !== sHere && <Link to={sPath} className="text-link hover:underline">→</Link>}
            <span className="block pl-3">{t(sCat)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1">{t('placeNoDouble')}</p>
    </Note>
  )
}

const vMENU = { INSTALL: 'installmentsBills', RECUR: 'recurringItems', GOAL: 'savingsGoals' }

/** true = lanjut simpan. Gagal cek (jaringan) -> tetap lanjut: ini hanya peringatan. */
export async function confirmNoDouble(ask, vBody) {
  let aM = []
  try {
    aM = (await apiFetch('/duplicates/check', { sMethod: 'POST', vBody })).Matches || []
  } catch {
    return true
  }
  if (!aM.length) return true
  const sList = aM
    .map((m) => `${t(vMENU[m.Kind])}: "${m.Name}" ${formatRp(m.Amount)}${m.Day ? ` · ${t('dupDay', { d: m.Day })}` : ''}`)
    .join('; ')
  return ask({ sTitle: t('dupTitle'), sBody: t('dupBody', { list: sList }), sOk: t('dupSaveAnyway'), bDanger: false })
}

// Nama yang terdengar bukan cicilan (dipakai di form Installments, hanya petunjuk)
const rxNOT_DEBT = /asuransi|premi|bpjs|langganan|iuran|listrik|internet|wifi|pdam|netflix|spotify|insurance|subscription/i
export const looksNotDebt = (s) => rxNOT_DEBT.test(s || '')
