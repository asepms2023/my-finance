// Halaman sementara untuk menu yang belum dibangun
export default function PlaceholderPage({ sTitle, sCode }) {
  return (
    <div className="rounded-xl bg-white p-6 shadow-sm">
      <p className="text-xs font-medium text-slate-400">{sCode}</p>
      <h1 className="mt-1 text-xl font-semibold text-primary">{sTitle}</h1>
      <p className="mt-3 text-sm text-slate-500">This module is not built yet.</p>
    </div>
  )
}
