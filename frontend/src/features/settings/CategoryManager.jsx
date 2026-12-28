// =========================
// KATEGORI (dipakai berdua) - kartu ringkas + pop-up "Kelola kategori" berisi matrix tanda
// Pengeluaran: Tetap (tidak dipotong "Sesuaikan ke batas") · Kebutuhan pokok (dasar target dana darurat)
// Pemasukan  : Rutin (penghasilan tetap, untuk rata-rata) · Pengembalian (uang kembali, mengurangi belanja)
// Tambah, ganti nama, nonaktifkan / aktifkan. Tidak ada hapus agar laporan lama utuh. Centang langsung tersimpan.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import InfoTip from '../../shared/InfoTip.jsx'
import Segmented from '../../shared/Segmented.jsx'
import Sheet from '../../shared/Sheet.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'

const sINPUT = 'input input-sm'
// [tanda, judul kolom, judul penjelasan, isi penjelasan]
const vCOLS = {
  EXPENSE: [
    ['fixed', 'Fixed', 'catFixedT', 'catFixedB'],
    ['essential', 'Essential', 'catEssentialT', 'catEssentialB'],
  ],
  INCOME: [
    ['regular', 'Regular', 'catRegularT', 'catRegularB'],
    ['refund', 'Refund', 'catRefundT', 'catRefundB'],
  ],
}
const sFIELD = { fixed: 'Fixed', essential: 'Essential', regular: 'Regular', refund: 'Refund' }

export default function CategoryManager() {
  // tampil langsung di bagian Settings (sama seperti bagian lain), bukan lewat jendela terpisah
  const [vData, setData] = useState(null)
  useEffect(() => {
    apiFetch('/categories').then(setData).catch(() => setData({ Expense: [], Income: [] }))
  }, [])
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">{t('catCount', { exp: vData.Expense.length, inc: vData.Income.length })}</p>
      <ManageSheet vData={vData} setData={setData} bInline />
    </div>
  )
}

// isi kelola kategori: langsung di halaman (Settings) atau dalam jendela
function Wrap({ bInline, onClose, children }) {
  if (bInline) return <div className="space-y-3">{children}</div>
  return (
    <Sheet sTitle={t('manageCategories')} onClose={onClose} sWidth="sm:max-w-3xl">
      {children}
    </Sheet>
  )
}

function ManageSheet({ vData, setData, onClose, bInline = false }) {
  const toast = useToast()
  const [sType, setType] = useState('EXPENSE')
  const [sName, setName] = useState('')
  const [bBusy, setBusy] = useState(false)
  const aRows = sType === 'EXPENSE' ? vData.Expense : vData.Income
  const aCols = vCOLS[sType]

  async function call(sPath, sMethod, vBody, sOk) {
    setBusy(true)
    try {
      setData(await apiFetch(sPath, { sMethod, vBody }))
      if (sOk) toast.success(sOk)
      return true
    } catch (e) {
      toast.error(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }
  async function add(e) {
    e.preventDefault()
    if (await call('/categories', 'POST', { name: sName, type: sType }, t('v1Added', { v1: sName.trim() }))) setName('')
  }
  const flag = (r, k, b) => call(`/categories/${r.CategoryId}/flag`, 'POST', { flag: k, value: b })
  // Rutin & Pengembalian tidak bisa bersamaan
  const blocked = (r, k) => (k === 'regular' && r.Refund) || (k === 'refund' && r.Regular)

  return (
    <Wrap bInline={bInline} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          aOptions={[
            ['EXPENSE', t('expense')],
            ['INCOME', t('income2')],
          ]}
          sValue={sType}
          onChange={setType}
          sLabel={t('categoryType')}
        />
        <form onSubmit={add} noValidate className="flex min-w-0 flex-1 basis-56 gap-2">
          <input value={sName} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={t('newCategoryName')} className={`${sINPUT} min-w-0 flex-1`} />
          <button type="submit" disabled={bBusy || sName.trim().length < 2} className="btn btn-primary btn-sm">
            + {t('add')}
          </button>
        </form>
      </div>

      <div className="tbl-scroll mt-3 rounded-xl border border-line">
        <table className="w-full text-sm">
          <thead className="thead-acc text-left text-xs">
            <tr>
              <th className="px-3 py-2 font-semibold">{t('category')}</th>
              {aCols.map(([k, , sT, sB]) => (
                <th key={k} className="w-20 px-1 py-2 text-center font-semibold sm:w-32">
                  <InfoTip sTitle={t(sT)} aLines={[t(sB)]}>
                    {t(sT)}
                  </InfoTip>
                </th>
              ))}
              <th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">{t('used')}</th>
            </tr>
          </thead>
          <tbody>
            {aRows.map((r) => (
              <Row key={`${r.CategoryId}-${r.Name}`} r={r} aCols={aCols} bBusy={bBusy} flag={flag} blocked={blocked} call={call} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 space-y-1 text-xs text-muted">
        {aCols.map(([k, , sT, sB]) => (
          <p key={k}>
            <b className="text-body">{t(sT)}</b> = {t(sB)}
          </p>
        ))}
        <p>{sType === 'INCOME' ? t('catOneOfTwo') : t('catBothOk')}</p>
        <p>{t('catAutoSave')}</p>
      </div>
    </Wrap>
  )
}

function Row({ r, aCols, bBusy, flag, blocked, call }) {
  const [bEdit, setEdit] = useState(false)
  const [sName, setName] = useState(r.Name)
  return (
    <tr className={`border-t border-line align-top ${r.Active ? '' : 'opacity-60'}`}>
      <td className="px-3 py-2.5">
        {bEdit ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (await call(`/categories/${r.CategoryId}`, 'PUT', { name: sName })) setEdit(false)
            }}
            className="flex flex-wrap gap-2"
          >
            <input value={sName} onChange={(e) => setName(e.target.value)} maxLength={40} className={`${sINPUT} min-w-0 flex-1`} autoFocus />
            <button type="submit" disabled={bBusy} className="btn btn-primary btn-sm">{t('save')}</button>
            <button type="button" onClick={() => (setEdit(false), setName(r.Name))} className="btn btn-sm">{t('cancel')}</button>
          </form>
        ) : (
          <>
            <span className="font-semibold text-ink">{r.Name}</span>
            <span className="block text-xs text-muted">
              <span className="sm:hidden">{r.Used} {t('transactionS')} · </span>
              {!r.Active && `${t('inactive')} · `}
              {r.Locked ? (
                t('system').replace(/^[\s·]+/, '')
              ) : (
                <>
                  <button type="button" onClick={() => setEdit(true)} className="cursor-pointer text-link hover:underline">
                    {t('rename')}
                  </button>
                  {' · '}
                  <button
                    type="button"
                    disabled={bBusy}
                    onClick={() => call(`/categories/${r.CategoryId}/active`, 'POST', { active: !r.Active })}
                    className="cursor-pointer hover:underline"
                  >
                    {r.Active ? t('deactivate') : t('activate')}
                  </button>
                </>
              )}
            </span>
          </>
        )}
      </td>
      {aCols.map(([k]) => (
        <td key={k} className="px-1 py-2.5 text-center">
          <input
            type="checkbox"
            aria-label={`${r.Name} · ${k}`}
            checked={Boolean(r[sFIELD[k]])}
            disabled={bBusy || blocked(r, k)}
            onChange={(e) => flag(r, k, e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-[var(--c-accent)] disabled:cursor-not-allowed disabled:opacity-30"
          />
        </td>
      ))}
      <td className="hidden px-3 py-2.5 text-right text-muted tabular-nums sm:table-cell">{r.Used}</td>
    </tr>
  )
}
