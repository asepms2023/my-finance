// =========================
// SUSUNAN KARTU DINAMIS (masonry): kartu pendek tidak menyisakan ruang kosong.
// Kartu berikutnya selalu masuk ke kolom yang paling pendek (urutan tetap kira-kira kiri→kanan, atas→bawah).
// Tinggi kartu diukur dengan ResizeObserver, jadi ikut berubah saat bagian kartu dibuka/ditutup.
// aBreak: [[lebar layar minimal, jumlah kolom], ...] dari yang terbesar
// =========================
import { useEffect, useMemo, useRef, useState } from 'react'

function useCols(aBreak) {
  const pick = () => {
    for (const [nMin, nCols] of aBreak) if (window.matchMedia(`(min-width: ${nMin}px)`).matches) return nCols
    return 1
  }
  const [n, setN] = useState(pick)
  useEffect(() => {
    const fn = () => setN(pick())
    window.addEventListener('resize', fn)
    return () => window.removeEventListener('resize', fn)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return n
}

export default function Masonry({ aItems, aBreak, sGap = 'gap-3' }) {
  const nCols = useCols(aBreak)
  const [vH, setH] = useState({}) // kunci -> tinggi (px)
  const vRefs = useRef(new Map())
  const roRef = useRef(null)
  useEffect(() => {
    roRef.current = new ResizeObserver((aEnt) => {
      setH((o) => {
        let bChg = false
        const n = { ...o }
        for (const e of aEnt) {
          const k = e.target.dataset.k
          const h = Math.round(e.contentRect.height)
          if (n[k] !== h) {
            n[k] = h
            bChg = true
          }
        }
        return bChg ? n : o
      })
    })
    vRefs.current.forEach((el) => roRef.current.observe(el))
    return () => roRef.current.disconnect()
  }, [])
  const setRef = (k) => (el) => {
    const m = vRefs.current
    if (el) {
      if (m.get(k) !== el) {
        m.set(k, el)
        roRef.current?.observe(el)
      }
    } else if (m.has(k)) {
      roRef.current?.unobserve(m.get(k))
      m.delete(k)
    }
  }
  const aColumns = useMemo(() => {
    const aC = Array.from({ length: nCols }, () => ({ h: 0, a: [] }))
    for (const el of aItems) {
      const c = aC.reduce((best, x) => (x.h < best.h - 1 ? x : best), aC[0])
      c.a.push(el)
      c.h += (vH[el.key] ?? 320) + 12
    }
    return aC
  }, [aItems, nCols, vH])
  if (nCols <= 1) return <div className={`flex flex-col ${sGap}`}>{aItems}</div>
  return (
    <div className={`flex items-start ${sGap}`}>
      {aColumns.map((c, i) => (
        <div key={i} className={`flex min-w-0 flex-1 flex-col ${sGap}`}>
          {c.a.map((el) => (
            <div key={el.key} data-k={el.key} ref={setRef(el.key)}>
              {el}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
