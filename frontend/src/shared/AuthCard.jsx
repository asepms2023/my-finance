// Kartu standar halaman Login / Forgot / Change Password
export default function AuthCard({ sSubtitle, children }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-surface p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-md">
        <div className="mb-6 text-center">
          <img src="/pwa-192.png" alt="" className="mx-auto h-14 w-14 rounded-2xl" />
          <h1 className="mt-3 text-xl font-bold text-primary">MY FINANCE</h1>
          {sSubtitle && <p className="text-sm text-slate-500">{sSubtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}

export function Notice({ sType = 'error', children }) {
  if (!children) return null
  const sCls = {
    error: 'bg-red-50 text-danger',
    warn: 'bg-amber-50 text-warning',
    ok: 'bg-emerald-50 text-success',
  }[sType]
  return <p className={`rounded-lg p-3 text-sm ${sCls}`}>{children}</p>
}

export function PrimaryButton({ bBusy, children, ...vProps }) {
  return (
    <button
      type="submit"
      {...vProps}
      disabled={bBusy || vProps.disabled}
      className="w-full rounded-lg bg-accent py-2.5 font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {bBusy ? 'Please wait…' : children}
    </button>
  )
}
