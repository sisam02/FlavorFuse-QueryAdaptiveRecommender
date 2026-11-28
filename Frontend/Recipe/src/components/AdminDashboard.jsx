"use client"

import { useState, useEffect } from "react"
import { ChefHat, LogOut, Users, UtensilsCrossed } from "lucide-react"
import UserManagement from "./UserManagement"
import RecipeManagement from "./RecipeManagement"
import AdminLogin from "./AdminLogin"
import { ADMIN_AUTH_EXPIRED } from "../adminApi"

const TABS = [
  { id: "recipes", label: "Recipes", icon: UtensilsCrossed },
  { id: "users", label: "Users", icon: Users },
]

const AdminDashboard = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(localStorage.getItem("adminToken")))
  const [activeTab, setActiveTab] = useState("recipes")
  const [sessionExpired, setSessionExpired] = useState(false)

  const logout = () => {
    localStorage.removeItem("adminToken")
    setIsAuthenticated(false)
  }

  // Any admin request that comes back 401/403 (e.g. the 24 h token ran out) lands here.
  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem("adminToken")
      setSessionExpired(true)
      setIsAuthenticated(false)
    }
    window.addEventListener(ADMIN_AUTH_EXPIRED, onExpired)
    return () => window.removeEventListener(ADMIN_AUTH_EXPIRED, onExpired)
  }, [])

  if (!isAuthenticated) {
    return (
      <>
        {sessionExpired && (
          <p className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-full px-4 py-2 shadow" role="status">
            Your session expired. Please sign in again.
          </p>
        )}
        <AdminLogin
          onLogin={(token) => {
            localStorage.setItem("adminToken", token)
            setSessionExpired(false)
            setIsAuthenticated(true)
          }}
        />
      </>
    )
  }

  return (
    <div className="min-h-screen bg-canvas">
      <header className="bg-white border-b border-stone-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between h-16">
          <div className="flex items-center gap-2 font-bold text-stone-900">
            <span className="grid place-items-center w-8 h-8 rounded-lg bg-orange-600 text-white"><ChefHat size={18} /></span>
            FlavorFuse <span className="font-normal text-stone-500">Admin</span>
          </div>
          <div className="flex items-center gap-2">
            <a href="/" className="px-4 py-2 rounded-full text-sm font-medium text-stone-700 hover:bg-stone-100">View site</a>
            <button
              onClick={logout}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              <LogOut size={16} /> Log out
            </button>
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-6" aria-label="Admin sections">
          {/* eslint-disable-next-line no-unused-vars */}
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? "page" : undefined}
              className={`inline-flex items-center gap-2 py-3 border-b-2 text-sm font-medium transition-colors ${
                activeTab === id
                  ? "border-orange-600 text-orange-700"
                  : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {activeTab === "recipes" && <RecipeManagement />}
        {activeTab === "users" && <UserManagement />}
      </main>
    </div>
  )
}

export default AdminDashboard
