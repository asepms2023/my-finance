// =========================
// KONFIRMASI SEBELUM AKSI BERISIKO (hapus, nonaktifkan, hentikan, arsipkan, timpa angka)
// const [ask, confirmNode] = useConfirm()
// if (!(await ask({ sTitle, sBody, sOk, bDanger }))) return
// Taruh {confirmNode} di JSX komponen. Tombol: [Batal] [Aksi] rata kanan; aksi berbahaya berwarna merah.
// =========================
import { useState } from 'react'
import Sheet from './Sheet.jsx'
import { t } from '../i18n/index.js'

export function ConfirmSheet({ sTitle, sBody, sOk, bDanger = true, onAnswer }) {
  return (
    <Sheet sTitle={sTitle} onClose={() => onAnswer(false)} sWidth="sm:max-w-md">
      {sBody && <p className="text-sm text-muted">{sBody}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={() => onAnswer(false)}>
          {t('cancel')}
        </button>
        <button type="button" autoFocus className={`btn ${bDanger ? 'btn-danger' : 'btn-primary'}`} onClick={() => onAnswer(true)}>
          {sOk || t('confirm')}
        </button>
      </div>
    </Sheet>
  )
}

export function useConfirm() {
  const [vAsk, setAsk] = useState(null)
  const ask = (vOpt) => new Promise((fnRes) => setAsk({ ...vOpt, fnRes }))
  const answer = (b) => {
    vAsk?.fnRes(b)
    setAsk(null)
  }
  const node = vAsk ? <ConfirmSheet {...vAsk} onAnswer={answer} /> : null
  return [ask, node]
}
