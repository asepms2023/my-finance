// Ukuran data: 193 KB, 2,7 MB (format Indonesia)
export function fmtBytes(n) {
  const v = Number(n || 0)
  if (v >= 1048576) return `${(v / 1048576).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`
  if (v >= 1024) return `${Math.round(v / 1024).toLocaleString('id-ID')} KB`
  return `${v} B`
}
