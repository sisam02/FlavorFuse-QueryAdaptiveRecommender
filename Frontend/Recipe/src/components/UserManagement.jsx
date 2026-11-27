"use client"

import { useState, useEffect, useCallback } from "react"
import { Heart, Loader2, Trash2, X } from "lucide-react"
import adminApi, { errorMessage } from "../adminApi"

const imageFor = (r) =>
  /^https?:\/\//i.test(r.image_url || "") ? r.image_url : `http://localhost:8000/images/${r.recipe_id}.jpg`

const UserManagement = () => {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [bookmarks, setBookmarks] = useState(null) // { user, recipes } while the dialog is open
  const [busyId, setBusyId] = useState(null)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await adminApi.get("/admin/users")
      setUsers(data)
      setError("")
    } catch (err) {
      setError(errorMessage(err, "Failed to load users"))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const deleteUser = async (user) => {
    if (!window.confirm(`Delete ${user.email}? Their saved recipes are deleted too. This cannot be undone.`)) return
    setBusyId(user._id)
    try {
      await adminApi.delete(`/admin/users/${user._id}`)
      setUsers((prev) => prev.filter((u) => u._id !== user._id))
      setNotice(`Deleted ${user.email}.`)
    } catch (err) {
      setNotice(errorMessage(err, "Failed to delete user"))
    } finally {
      setBusyId(null)
    }
  }

  const viewBookmarks = async (user) => {
    setBusyId(user._id)
    try {
      const { data } = await adminApi.get(`/admin/users/${user._id}/bookmarks`)
      setBookmarks({ user: data.user, recipes: data.bookmarks })
    } catch (err) {
      setNotice(errorMessage(err, "Failed to load saved recipes"))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-stone-900">Users</h1>
        <p className="text-stone-600 mt-1">{loading ? "Loading…" : `${users.length} registered user${users.length === 1 ? "" : "s"}`}</p>
      </div>

      {notice && (
        <p className="mb-4 flex justify-between items-center bg-stone-100 text-stone-800 text-sm rounded-xl px-4 py-2.5" role="status">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss" className="text-stone-500 hover:text-stone-800"><X size={16} /></button>
        </p>
      )}

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-red-800" role="alert">
          <p>{error}</p>
          <button onClick={fetchUsers} className="mt-3 px-4 py-1.5 rounded-full bg-white border border-red-200 text-sm font-medium hover:bg-red-100">Retry</button>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-16 text-stone-400"><Loader2 className="animate-spin" /></div>
      ) : users.length === 0 ? (
        <p className="text-center py-16 text-stone-500 bg-white border border-dashed border-stone-300 rounded-2xl">No users yet.</p>
      ) : (
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-5 py-3 font-medium">User</th>
                  <th className="px-5 py-3 font-medium">Joined</th>
                  <th className="px-5 py-3 font-medium">Saved</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {users.map((u) => (
                  <tr key={u._id} className="hover:bg-stone-50">
                    <td className="px-5 py-3">
                      <p className="font-medium text-stone-900">{u.username}</p>
                      <p className="text-stone-500">{u.email}</p>
                    </td>
                    <td className="px-5 py-3 text-stone-600 whitespace-nowrap">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "–"}
                    </td>
                    <td className="px-5 py-3">
                      <button
                        onClick={() => viewBookmarks(u)}
                        disabled={busyId === u._id || !(u.favorites?.length > 0)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-50 text-orange-800 font-medium hover:bg-orange-100 disabled:opacity-50 disabled:hover:bg-orange-50"
                      >
                        <Heart size={14} /> {u.favorites?.length || 0}
                      </button>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => deleteUser(u)}
                        disabled={busyId === u._id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={15} /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {bookmarks && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-sm grid place-items-center p-4" onClick={() => setBookmarks(null)} role="dialog" aria-modal="true">
          <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[85vh] overflow-y-auto p-6 shadow-lift" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-stone-900">Saved by {bookmarks.user.username}</h2>
                <p className="text-sm text-stone-500">{bookmarks.recipes.length} recipe{bookmarks.recipes.length === 1 ? "" : "s"}</p>
              </div>
              <button onClick={() => setBookmarks(null)} aria-label="Close" className="p-1.5 rounded-full hover:bg-stone-100"><X size={20} /></button>
            </div>
            {bookmarks.recipes.length === 0 ? (
              <p className="text-stone-500 text-center py-8">None of their saved recipes exist any more.</p>
            ) : (
              <ul className="grid sm:grid-cols-2 gap-3">
                {bookmarks.recipes.map((r) => (
                  <li key={r._id} className="flex gap-3 items-center border border-stone-200 rounded-xl p-2">
                    <img src={imageFor(r)} alt="" className="w-16 h-16 rounded-lg object-cover bg-stone-100" onError={(e) => { e.currentTarget.style.visibility = "hidden" }} />
                    <div className="min-w-0">
                      <p className="font-medium text-stone-900 truncate">{r.recipe_name}</p>
                      <p className="text-xs text-stone-500">ID {r.recipe_id}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default UserManagement
