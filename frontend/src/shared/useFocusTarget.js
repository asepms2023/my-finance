// Tautan dari transaksi ke modul asalnya: ?focus=<id elemen> → gulir ke elemen itu dan sorot sebentar
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'

const aHIGHLIGHT = ['ring-2', 'ring-accent', 'ring-offset-2', 'rounded-lg']

export default function useFocusTarget(bReady) {
  const [vParams] = useSearchParams()
  const sFocus = vParams.get('focus')
  const sNonce = vParams.get('n') // klik tautan yang sama lagi -> sorot lagi
  useEffect(() => {
    if (!bReady || !sFocus) return undefined
    let nTries = 0
    let iTimer = null
    const find = () => {
      const vEl = document.getElementById(sFocus)
      if (vEl) {
        vEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
        vEl.classList.add(...aHIGHLIGHT)
        iTimer = setTimeout(() => vEl.classList.remove(...aHIGHLIGHT), 3000)
      } else if (nTries++ < 15) {
        iTimer = setTimeout(find, 200) // panel yang dimuat belakangan (mis. Recurring)
      }
    }
    find()
    return () => clearTimeout(iTimer)
  }, [bReady, sFocus, sNonce])
}
