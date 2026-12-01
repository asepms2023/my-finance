// =========================
// MYFFAFIN000 - LOGIN (kerangka tampilan; proses login dibuat di modul Auth)
// =========================
import { useState } from 'react'

export default function LoginPage() {
  const [sIdentity, setIdentity] = useState('')
  const [sPassword, setPassword] = useState('')
  const [sInfo, setInfo] = useState('')

  function handleSubmit(vEvent) {
    vEvent.preventDefault()
    setInfo('Sign in will be available after the Auth module is built.')
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-surface p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-md">
        <div className="mb-6 text-center">
          <img src="/pwa-192.png" alt="" className="mx-auto h-14 w-14 rounded-2xl" />
          <h1 className="mt-3 text-xl font-bold text-primary">MY FINANCE</h1>
          <p className="text-sm text-slate-500">Sign in to continue</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Username or Email</span>
            <input
              type="text"
              autoComplete="username"
              value={sIdentity}
              onChange={(vEvent) => setIdentity(vEvent.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
              required
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={sPassword}
              onChange={(vEvent) => setPassword(vEvent.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
              required
            />
          </label>

          {sInfo && <p className="rounded-lg bg-amber-50 p-3 text-sm text-warning">{sInfo}</p>}

          <button
            type="submit"
            className="w-full rounded-lg bg-accent py-2.5 font-semibold text-white hover:bg-blue-600"
          >
            Sign In
          </button>

          <button type="button" className="w-full text-center text-sm text-accent hover:underline">
            Forgot password?
          </button>
        </form>
      </div>
    </div>
  )
}
