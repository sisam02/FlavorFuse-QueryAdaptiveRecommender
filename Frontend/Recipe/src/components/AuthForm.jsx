"use client"

import { useState } from "react"
import { ChefHat, Eye, EyeOff, Loader2, Lock, Mail, User } from "lucide-react"

const ICONS = { email: Mail, password: Lock, name: User }

const inputClass =
  "w-full pl-11 pr-4 py-3 bg-white border border-stone-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:border-orange-400 focus:ring-4 focus:ring-orange-100 focus:outline-none"

/** One labelled field with a leading icon; password fields get a show/hide toggle. */
export const AuthField = ({ id, label, type = "text", hint, ...props }) => {
  const [visible, setVisible] = useState(false)
  const Icon = ICONS[props.icon] || Mail
  const isPassword = type === "password"
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-stone-800 mb-1.5">{label}</label>
      <div className="relative">
        <Icon size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        <input
          id={id}
          type={isPassword && visible ? "text" : type}
          required
          className={`${inputClass} ${isPassword ? "pr-12" : ""}`}
          {...props}
          icon={undefined}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-700"
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {hint && <p className="mt-1.5 text-xs text-stone-500">{hint}</p>}
    </div>
  )
}

/** Shared frame for the login and signup popups: logo, heading, form body, switch link. */
const AuthForm = ({ title, subtitle, onSubmit, loading, submitLabel, loadingLabel, error, success, footer, children }) => (
  <div>
    <div className="text-center mb-6">
      <span className="inline-grid place-items-center w-12 h-12 rounded-2xl bg-orange-600 text-white mb-4">
        <ChefHat size={26} />
      </span>
      <h2 className="text-2xl font-bold text-stone-900">{title}</h2>
      <p className="mt-1 text-sm text-stone-600">{subtitle}</p>
    </div>

    <form onSubmit={onSubmit} className="space-y-4">
      {children}

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5" role="alert">{error}</p>
      )}
      {success && (
        <p className="text-sm text-teal-800 bg-teal-50 border border-teal-100 rounded-xl px-4 py-2.5" role="status">{success}</p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-orange-600 text-white rounded-xl font-semibold hover:bg-orange-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
      >
        {loading && <Loader2 size={18} className="animate-spin" />}
        {loading ? loadingLabel : submitLabel}
      </button>
    </form>

    <p className="text-center text-sm text-stone-600 mt-5">{footer}</p>
  </div>
)

export default AuthForm
