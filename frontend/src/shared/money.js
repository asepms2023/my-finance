// =========================
// FORMAT RUPIAH (tampilan saja; perhitungan tetap di backend dengan Decimal)
// =========================
// Rupiah ditampilkan tanpa sen (mis. kebutuhan setor 6.045.081,25 -> 6.045.081); hitungan tetap presisi di backend
const vFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

export function formatRp(nValue, { bSign = false } = {}) {
  if (nValue === null || nValue === undefined || nValue === '') return '-'
  const nNum = Number(nValue)
  const sAbs = vFmt.format(Math.abs(nNum))
  const sSign = nNum < 0 ? '−' : bSign && nNum > 0 ? '+' : ''
  return `${sSign}Rp ${sAbs}`
}

// "1.250.000" / "-1.500.000" -> "1250000" / "-1500000" (string agar tidak jadi float)
export function parseRp(sText) {
  const sClean = String(sText ?? '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')
  return sClean === '' || sClean === '-' ? '' : sClean
}

export function groupRp(sRaw) {
  if (sRaw === '' || sRaw === '-') return sRaw
  const [sInt, sDec] = String(sRaw).split('.')
  const bNeg = sInt.startsWith('-')
  const sDigits = sInt.replace('-', '').replace(/^0+(?=\d)/, '')
  const sGrouped = sDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${bNeg ? '-' : ''}${sGrouped}${sDec !== undefined ? `,${sDec}` : ''}`
}
