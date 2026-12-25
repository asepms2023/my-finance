// Halaman sementara untuk menu yang belum dibangun
export default function PlaceholderPage({ sTitle, sCode }) {
  return (
    <div className="rounded-xl bg-panel p-6 shadow-sm">
      <p className="text-xs font-medium text-faint">{sCode}</p>
      <h1 className="mt-1 text-xl font-semibold text-heading">{sTitle}</h1>
      <p className="mt-3 text-sm text-muted">This module is not built yet.</p>
    </div>
  )
}
