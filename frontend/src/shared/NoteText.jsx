// Catatan buatan user ditampilkan beda dari teks sistem: miring + tanda kutip, maks 2 baris (teks penuh saat hover/ketuk-tahan),
// agar "· Admin" atau "· salah tanggal" tidak terbaca seperti status/label aplikasi.
export default function NoteText({ sText, sLabel = '', bBlock = false }) {
  if (!sText) return null
  return (
    <span
      title={sText}
      className={`${bBlock ? 'block' : ''} line-clamp-2 break-words text-slate-500 italic`}
    >
      {sLabel && <span className="not-italic">{sLabel}: </span>}“{sText}”
    </span>
  )
}
