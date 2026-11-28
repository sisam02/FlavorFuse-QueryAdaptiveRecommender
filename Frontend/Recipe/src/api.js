import axios from "axios"

const API = axios.create({
  baseURL: "http://localhost:5000", 
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
  },
})

API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token")
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  },
)

API.interceptors.response.use(
  (response) => response,
  (error) => {
    // A wrong password also returns 401; let the login form show that error instead of reloading.
    const isCredentialCheck = /\/auth\/(login|register)/.test(error.config?.url || "")
    if (error.response?.status === 401 && !isCredentialCheck) {
      localStorage.removeItem("token")
      localStorage.removeItem("currentUser")
      window.location.reload()
    }
    return Promise.reject(error)
  },
)

export default API
