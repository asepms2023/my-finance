// =========================
// CEK SALDO DOMPET ASAL (expense, transfer, bayar cicilan)
// - Dompet asal bersaldo 0 / minus: tombol simpan disembunyikan sampai dompet diganti
// - Saldo kurang: sisanya bisa dibayar dari dompet lain (yang saldonya > 0), maks. 3 dompet tambahan
// - Kartu kredit tidak dicek (memang berupa hutang)
// Dipakai: const vCover = useWalletCover({...}); tampilkan {vCover.node}; tombol simpan hanya bila vCover.bOk;
//          kirim parts: vCover.aPayload
// =========================
import { useState } from 'react'
import MoneyInput from './MoneyInput.jsx'
import { formatRp } from './money.js'
import Icon from './Icon.jsx'
import { t } from '../i18n/index.js'
import SmartSelect from './SmartSelect.jsx'

const nMAX_PARTS = 3

export function useWalletCover({ aWallets, sMainId, nTotal, nRelease = 0, bEnabled = true, bAllowParts = true }) {
  const [aParts, setParts] = useState([]) // [{ id, amount }]
  const vById = Object.fromEntries((aWallets || []).map((w) => [String(w.WalletId), w]))
  const vMain = vById[String(sMainId)]
  // dompet tambahan yang sudah tidak valid (mis. dompet utama diganti ke dompet itu) diabaikan
  const aValid = aParts.filter((p) => vById[p.id] && p.id !== String(sMainId))
  const nParts = aValid.reduce((n, p) => n + Number(p.amount || 0), 0)

  if (!bEnabled || !vMain || vMain.Type === 'CREDIT' || !(nTotal > 0)) {
    return { bOk: true, node: null, aPayload: [], reset: () => setParts([]) }
  }
  const nMainBal = Number(vMain.Balance) + Number(nRelease || 0)
  const nMainNeed = nTotal - nParts
  const aFree = (aWallets || []).filter(
    (w) => w.Type !== 'CREDIT' && Number(w.Balance) > 0 && String(w.WalletId) !== String(sMainId) && !aValid.some((p) => p.id === String(w.WalletId)),
  )
  const bPartsOk = aValid.every((p) => Number(p.amount) > 0 && Number(p.amount) <= Number(vById[p.id].Balance))
  const bOk = nMainBal > 0 && nMainNeed > 0 && nMainNeed <= nMainBal && bPartsOk
  const nShort = Math.max(0, nMainNeed - Math.max(0, nMainBal))

  function addPart() {
    const w = aFree[0]
    if (!w) return
    setParts([...aValid, { id: String(w.WalletId), amount: String(Math.min(nShort, Number(w.Balance))) }])
  }
  const setPart = (k, vNew) => setParts(aValid.map((p, i) => (i === k ? { ...p, ...vNew } : p)))

  let node = null
  if (nMainBal <= 0) {
    node = <p className="rounded-lg bg-danger-soft p-2 text-sm text-danger">{vMain.Name} {t('hasNoBalance')}{formatRp(nMainBal)}{t('chooseAnotherWallet2')}</p>
  } else if (nMainNeed > nMainBal || aValid.length > 0) {
    node = (
      <div className="space-y-2 rounded-lg bg-warning-soft p-3 text-sm">
        <p className={nMainNeed > nMainBal ? 'text-warning' : 'text-body'}>
          {vMain.Name}: {formatRp(nMainBal)} {t('availablePays')} {formatRp(Math.max(0, nMainNeed))}
          {nShort > 0 && <b> {t('short')} {formatRp(nShort)}</b>}
        </p>
        {aValid.map((p, k) => {
          const vW = vById[p.id]
          const bOver = Number(p.amount) > Number(vW.Balance)
          return (
            <div key={p.id} className="grid grid-cols-[1fr_9rem_auto] items-end gap-2">
              <label className="block">
                <span className="text-xs text-muted">{t('restFrom')}</span>
                <SmartSelect
                  value={p.id}
                  onChange={(e) => setPart(k, { id: e.target.value })}
                  className="mt-1 w-full input"
                >
                  {[vW, ...aFree].map((w) => (
                    <option key={w.WalletId} value={w.WalletId}>
                      {w.Name} ({formatRp(w.Balance)})
                    </option>
                  ))}
                </SmartSelect>
              </label>
              <MoneyInput aria-label={t('amountFromName', { name: vW.Name })} sValue={p.amount} onChange={(s) => setPart(k, { amount: s })} />
              <button type="button" onClick={() => setParts(aValid.filter((_, i) => i !== k))} className="pb-2 text-faint hover:text-danger" aria-label={t('remove')}>
                <Icon sName="close" className="h-4 w-4" />
              </button>
              {bOver && <p className="col-span-3 text-xs text-danger">{t('moreThan')} {vW.Name} {t('has2')}{formatRp(vW.Balance)}).</p>}
            </div>
          )
        })}
        {nShort > 0 && bAllowParts && aFree.length > 0 && aValid.length < nMAX_PARTS && (
          <button type="button" onClick={addPart} className="text-sm font-semibold text-link hover:underline">
            {t('payTheRest')} {formatRp(nShort)} {t('fromAnotherWallet')}
          </button>
        )}
        {nShort > 0 && (!bAllowParts || aFree.length === 0) && (
          <p className="text-xs text-danger">{t('noOtherWalletWithBalanceLower')}</p>
        )}
        {nMainNeed <= 0 && <p className="text-xs text-danger">{t('theOtherWalletsAlreadyCoverEverything')}</p>}
      </div>
    )
  }
  return { bOk, node, aPayload: aValid.map((p) => ({ walletId: Number(p.id), amount: p.amount })), reset: () => setParts([]) }
}
