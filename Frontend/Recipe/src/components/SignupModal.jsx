"use client"

import { useState } from "react"
import Modal from "./Modal"
import AuthForm, { AuthField } from "./AuthForm"
import API from "../api"

const SignupModal = ({ isOpen, onClose, switchToLogin }) => {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [loading, setLoading] = useState(false)

  const handleSignup = async (e) => {
    e.preventDefault()
    setError("")
    setSuccess("")
    if (password.length < 6) {
      setError("Password must be at least 6 characters.")
      return
    }
    setLoading(true)
    try {
      await API.post("/auth/register", { email, password, username: name })
      setSuccess("Account created! Taking you to log in…")
      setName("")
      setEmail("")
      setPassword("")
      setTimeout(() => {
        setSuccess("")
        onClose()
        switchToLogin()
      }, 1200)
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          (err.response ? "Sign up failed" : "Cannot reach the server. Check that it is running on port 5000."),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md">
      <AuthForm
        title="Create your account"
        subtitle="Save your favourite recipes and find them again anywhere."
        onSubmit={handleSignup}
        loading={loading}
        submitLabel="Create account"
        loadingLabel="Creating account…"
        error={error}
        success={success}
        footer={
          <>
            Already have an account?{" "}
            <button type="button" onClick={switchToLogin} className="font-semibold text-orange-700 hover:text-orange-800">
              Log in
            </button>
          </>
        }
      >
        <AuthField
          id="signup-name" label="Name" icon="name" autoComplete="name" autoFocus
          value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name"
        />
        <AuthField
          id="signup-email" label="Email" type="email" icon="email" autoComplete="email"
          value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
        />
        <AuthField
          id="signup-password" label="Password" type="password" icon="password" autoComplete="new-password"
          hint="At least 6 characters." minLength={6}
          value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Choose a password"
        />
      </AuthForm>
    </Modal>
  )
}

export default SignupModal
