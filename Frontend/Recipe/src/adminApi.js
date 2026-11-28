import axios from "axios"

// Admin requests go to the account server (port 5000) with the admin token.
// If the server says the token is missing, expired or not an admin's, tell the dashboard to
// sign out, instead of showing a misleading "cannot connect to server" message.
export const ADMIN_AUTH_EXPIRED = "admin-auth-expired"

const adminApi = axios.create({ baseURL: "http://localhost:5000", timeout: 15000 })

adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem("adminToken")
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

adminApi.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status
    const isLogin = error.config?.url?.includes("/admin/login")
    if ((status === 401 || status === 403) && !isLogin) {
      window.dispatchEvent(new Event(ADMIN_AUTH_EXPIRED))
    }
    return Promise.reject(error)
  },
)

/** A message a person can act on, whatever went wrong. */
export const errorMessage = (err, fallback = "Something went wrong") => {
  if (err.response?.data?.detail) return err.response.data.detail
  if (err.code === "ERR_NETWORK" || err.code === "ECONNABORTED")
    return "Cannot reach the server. Check that it is running on port 5000."
  return fallback
}

export default adminApi
