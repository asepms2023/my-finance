// =========================
// IKON: semua ikon berupa file SVG di src/assets/icons (warna ikut teks / currentColor)
// Pakai: <Icon sName="bell" /> · ukuran lewat className (default h-[18px] w-[18px])
// =========================
const vICONS = import.meta.glob('../assets/icons/*.svg', { query: '?raw', import: 'default', eager: true })
const vBY_NAME = Object.fromEntries(Object.entries(vICONS).map(([sPath, sSvg]) => [sPath.split('/').pop().replace('.svg', ''), sSvg]))

export default function Icon({ sName, className = 'h-[18px] w-[18px]', sTitle }) {
  const sSvg = vBY_NAME[sName]
  if (!sSvg) return null
  return (
    <span
      className={`inline-block shrink-0 [&>svg]:h-full [&>svg]:w-full ${className}`}
      role={sTitle ? 'img' : undefined}
      aria-label={sTitle}
      aria-hidden={sTitle ? undefined : true}
      dangerouslySetInnerHTML={{ __html: sSvg }}
    />
  )
}
