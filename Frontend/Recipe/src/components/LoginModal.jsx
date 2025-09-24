"use client"

import { useState } from "react"
import Modal from "./Modal"
import API from "../api" // import Axios instance

const LoginModal = ({ isOpen, onClose, switchToSignup, setCurrentUser }) => {
  const [loginForm, setLoginForm] = useState({ email: "", password: "" })
  const [error, setError] = useState("")

  const handleLogin = async (e) => {
    e.preventDefault()
    setError("")

    try {
      const response = await API.post("/auth/login", {
        username: loginForm.email, // backend expects { username, password }
        password: loginForm.password,
      })

      // Save JWT token
      console.log("Login response:", response.data)
      localStorage.setItem("token", response.data.access_token)

      const userResponse = await API.get("/auth/me", {
        headers: { Authorization: `Bearer ${response.data.access_token}` },
      })

      setCurrentUser(userResponse.data)
      localStorage.setItem("currentUser", JSON.stringify(userResponse.data))

      // Close modal
      onClose()
    } catch (err) {
      setError(err.response?.data?.detail || "Login failed")
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <h2 className="text-2xl font-bold text-gray-800 mb-6">Welcome Back!</h2>

      {error && <p className="text-red-500 mb-4">{error}</p>}

      <form onSubmit={handleLogin} className="space-y-4">
        <input
          type="email"
          value={loginForm.email}
          onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
          required
          className="w-full px-4 py-3 border border-gray-300 rounded-lg"
          placeholder="Email"
        />
        <input
          type="password"
          value={loginForm.password}
          onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
          required
          className="w-full px-4 py-3 border border-gray-300 rounded-lg"
          placeholder="Password"
        />
        <button
          type="submit"
          className="w-full py-3 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-lg font-medium hover:shadow-lg transition-all"
        >
          Login
        </button>
      </form>

      <p className="text-center text-gray-600 mt-4">
        Don't have an account?{" "}
        <button onClick={switchToSignup} className="text-orange-500 font-medium hover:text-orange-600">
          Sign up
        </button>
      </p>
    </Modal>
  )
}

export default LoginModal
