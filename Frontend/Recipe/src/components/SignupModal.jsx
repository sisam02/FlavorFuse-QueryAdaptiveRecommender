"use client"

import { useState } from "react"
import Modal from "./Modal"
import API from "../api" // your Axios instance

const SignupModal = ({ isOpen, onClose, switchToLogin }) => {
  const [form, setForm] = useState({ name: "", email: "", password: "" })
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  const handleSignup = async (e) => {
    e.preventDefault()
    setError("")
    setSuccess("")

    try {
      await API.post("/auth/register", {
        email: form.email,
        password: form.password,
        username: form.name, // map name -> username
      })

      setSuccess("Signup successful! You can now login.")
      setForm({ name: "", email: "", password: "" })

      // Optionally switch to login modal automatically
      setTimeout(() => {
        onClose()
        switchToLogin()
      }, 1500)
    } catch (err) {
      setError(err.response?.data?.detail || "Signup failed")
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <h2 className="text-2xl font-bold text-gray-800 mb-6">Join FlavorFuse!</h2>
      {error && <p className="text-red-500 mb-4">{error}</p>}
      {success && <p className="text-green-500 mb-4">{success}</p>}
      <form onSubmit={handleSignup} className="space-y-4">
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
          className="w-full px-4 py-3 border border-gray-300 rounded-lg"
          placeholder="Full Name"
        />
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
          className="w-full px-4 py-3 border border-gray-300 rounded-lg"
          placeholder="Email"
        />
        <input
          type="password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
          className="w-full px-4 py-3 border border-gray-300 rounded-lg"
          placeholder="Password"
        />
        <button
          type="submit"
          className="w-full py-3 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-lg font-medium hover:shadow-lg transition-all"
        >
          Sign Up
        </button>
      </form>
      <p className="text-center text-gray-600 mt-4">
        Already have an account?{" "}
        <button onClick={switchToLogin} className="text-orange-500 font-medium hover:text-orange-600">
          Login
        </button>
      </p>
    </Modal>
  )
}

export default SignupModal
