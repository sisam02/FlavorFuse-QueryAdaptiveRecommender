"use client"

import { useState } from "react"
import Modal from "./Modal"
import AuthForm, { AuthField } from "./AuthForm"
import API from "../api"

const LoginModal = ({ isOpen, onClose, switchToSignup, setCurrentUser, onLoggedIn }) => {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const handleLogin = async (e) => {
    e.preventDefault()
    setError("")
    setLoading(true)
    try {
      const { data } = await API.post("/auth/login", { username: email, password })
      localStorage.setItem("token", data.access_token)

      const me = await API.get("/auth/me", { headers: { Authorization: `Bearer ${data.access_token}` } })
      setCurrentUser(me.data)
      localStorage.setItem("currentUser", JSON.stringify(me.data))
      if (onLoggedIn) onLoggedIn(me.data) // lets the page load this user's saved recipes

      setPassword("")
      onClose()
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          (err.response ? "Login failed" : "Cannot reach the server. Check that it is running on port 5000."),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md">
      <AuthForm
        title="Welcome back"
        subtitle="Log in to save recipes and keep them across visits."
        onSubmit={handleLogin}
        loading={loading}
        submitLabel="Log in"
        loadingLabel="Logging in…"
        error={error}
        footer={
          <>
            New to FlavorFuse?{" "}
            <button type="button" onClick={switchToSignup} className="font-semibold text-orange-700 hover:text-orange-800">
              Create an account
            </button>
          </>
        }
      >
        <AuthField
          id="login-email" label="Email" type="email" icon="email" autoComplete="email" autoFocus
          value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
        />
        <AuthField
          id="login-password" label="Password" type="password" icon="password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password"
        />
      </AuthForm>
    </Modal>
  )
}

export default LoginModal
