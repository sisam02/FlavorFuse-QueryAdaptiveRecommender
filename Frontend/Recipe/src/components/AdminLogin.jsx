"use client"

import { useState } from "react"
import { ChefHat, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react"
import adminApi, { errorMessage } from "../adminApi"

const AdminLogin = ({ onLogin }) => {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError("")
    try {
      const { data } = await adminApi.post("/admin/login", { email, password })
      onLogin(data.access_token)
    } catch (err) {
      setError(errorMessage(err, "Login failed"))
    } finally {
      setLoading(false)
    }
  }

  const input =
    "w-full pl-11 pr-4 py-3 bg-white border border-stone-200 rounded-xl focus:border-orange-400 focus:ring-4 focus:ring-orange-100 focus:outline-none"

  return (
    <main className="min-h-screen grid place-items-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <span className="inline-grid place-items-center w-12 h-12 rounded-2xl bg-orange-600 text-white mb-4">
            <ChefHat size={26} />
          </span>
          <h1 className="text-2xl font-bold text-stone-900">FlavorFuse Admin</h1>
          <p className="mt-1 text-stone-600">Sign in to manage recipes and users.</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-stone-200 shadow-lift p-6 sm:p-8 space-y-5">
          <div>
            <label htmlFor="admin-email" className="block text-sm font-semibold text-stone-800 mb-1.5">Email</label>
            <div className="relative">
              <Mail size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className={input}
              />
            </div>
          </div>

          <div>
            <label htmlFor="admin-password" className="block text-sm font-semibold text-stone-800 mb-1.5">Password</label>
            <div className="relative">
              <Lock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
              <input
                id="admin-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                className={`${input} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-700"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-orange-600 text-white rounded-xl font-semibold hover:bg-orange-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="text-center mt-6 text-sm">
          <a href="/" className="text-stone-500 hover:text-stone-800">← Back to FlavorFuse</a>
        </p>
      </div>
    </main>
  )
}

export default AdminLogin
