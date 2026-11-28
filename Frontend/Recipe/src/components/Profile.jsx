"use client"

import { useState, useEffect } from "react"
import { Heart, X, Edit2, Save, ImageOff } from "lucide-react"
import axios from "axios"

const round = (v) => (v === null || v === undefined || isNaN(Number(v)) ? "–" : Math.round(Number(v)))

const Profile = ({ currentUser, bookmarkedRecipes = [], onRecipeClick, onRemoveBookmark, onUpdateProfile }) => {
  const [isEditing, setIsEditing] = useState(false)
  const [editedProfile, setEditedProfile] = useState({ name: "", email: "" })
  const [saved, setSaved] = useState([])
  const [loading, setLoading] = useState(true)
  const [failedImages, setFailedImages] = useState({})

  useEffect(() => {
    if (currentUser) {
      setEditedProfile({ name: currentUser.username || currentUser.name || "", email: currentUser.email || "" })
    }
  }, [currentUser])

  // The saved list comes from the parent (which keeps it in sync with the server), so removing a
  // recipe here, or saving one elsewhere, updates this list without another account request.
  useEffect(() => {
    let cancelled = false
    const ids = bookmarkedRecipes.map(String).filter((id) => /^\d+$/.test(id))
    if (ids.length === 0) {
      setSaved([])
      setLoading(false)
      return
    }
    axios
      .get("http://localhost:8000/recipes/by-ids", { params: { ids: ids.join(",") } })
      .then((res) => {
        if (cancelled) return
        const byId = new Map(res.data.map((r) => [String(r.recipe_id), r]))
        setSaved(ids.map((id) => byId.get(id)).filter(Boolean)) // keep the order they were saved in
      })
      .catch((err) => console.error("Error fetching saved recipes:", err))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [bookmarkedRecipes])

  const cancelEdit = () => {
    setEditedProfile({ name: currentUser.username || currentUser.name || "", email: currentUser.email || "" })
    setIsEditing(false)
  }

  const saveProfile = () => {
    if (onUpdateProfile) onUpdateProfile(editedProfile)
    setIsEditing(false)
  }

  if (!currentUser) {
    return (
      <div className="text-center py-12">
        <h2 className="text-xl font-bold text-stone-900">Please log in</h2>
        <p className="text-stone-600 mt-2">Log in to see and manage your saved recipes.</p>
      </div>
    )
  }

  const name = currentUser.username || currentUser.name || "You"
  const input =
    "w-full px-3 py-2 border border-stone-200 rounded-lg focus:border-orange-400 focus:ring-4 focus:ring-orange-100 focus:outline-none"

  return (
    <div>
      {/* Account */}
      <div className="flex items-center gap-4 pb-6 border-b border-stone-200 pr-10">
        <div className="grid place-items-center w-14 h-14 rounded-full bg-orange-600 text-white text-xl font-bold shrink-0">
          {name.charAt(0).toUpperCase()}
        </div>
        {isEditing ? (
          <div className="flex-1 grid sm:grid-cols-2 gap-3">
            <input
              aria-label="Name"
              value={editedProfile.name}
              onChange={(e) => setEditedProfile({ ...editedProfile, name: e.target.value })}
              className={input}
            />
            <input
              aria-label="Email"
              type="email"
              value={editedProfile.email}
              onChange={(e) => setEditedProfile({ ...editedProfile, email: e.target.value })}
              className={input}
            />
            <div className="flex gap-2 sm:col-span-2">
              <button
                onClick={saveProfile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
              >
                <Save size={16} /> Save
              </button>
              <button
                onClick={cancelEdit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-stone-300 text-sm font-medium hover:bg-stone-50"
              >
                <X size={16} /> Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-stone-900 truncate">{name}</h2>
              <button
                onClick={() => setIsEditing(true)}
                aria-label="Edit profile"
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <Edit2 size={16} />
              </button>
            </div>
            <p className="text-stone-600 text-sm truncate">{currentUser.email}</p>
          </div>
        )}
      </div>

      {/* Saved recipes */}
      <div className="pt-6">
        <div className="flex items-center gap-2 mb-5">
          <Heart size={20} className="text-red-500" fill="currentColor" />
          <h3 className="text-lg font-semibold text-stone-900">Saved recipes</h3>
          <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 text-sm font-medium">
            {saved.length}
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-2xl border border-stone-200 overflow-hidden animate-pulse">
                <div className="aspect-[4/3] bg-stone-200" />
                <div className="p-4 space-y-2">
                  <div className="h-4 bg-stone-200 rounded w-4/5" />
                  <div className="h-3 bg-stone-100 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : saved.length === 0 ? (
          <div className="text-center py-12 rounded-2xl bg-stone-50 border border-dashed border-stone-300">
            <Heart size={32} className="mx-auto text-stone-300 mb-3" />
            <p className="font-medium text-stone-800">Nothing saved yet</p>
            <p className="text-sm text-stone-500 mt-1">Tap the heart on any recipe to keep it here.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {saved.map((recipe) => {
              const id = recipe.recipe_id
              return (
                <li
                  key={id}
                  className="group rounded-2xl border border-stone-200 bg-white overflow-hidden shadow-card hover:shadow-lift transition-shadow flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onRecipeClick && onRecipeClick(recipe)}
                    className="text-left flex-1"
                    aria-label={`Open ${recipe.recipe_name}`}
                  >
                    <div className="relative aspect-[4/3] bg-stone-100">
                      {failedImages[id] ? (
                        <div className="absolute inset-0 grid place-items-center text-stone-300">
                          <ImageOff size={28} />
                        </div>
                      ) : (
                        <img
                          src={recipe.image_url}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 w-full h-full object-cover"
                          onError={() => setFailedImages((f) => ({ ...f, [id]: true }))}
                        />
                      )}
                    </div>
                    <div className="p-4">
                      <h4 className="font-semibold text-stone-900 leading-snug line-clamp-2 min-h-[2.75rem]">
                        {recipe.recipe_name}
                      </h4>
                      <p className="text-xs text-stone-500 mt-1">
                        {round(recipe.calories)} kcal · {round(recipe.protein)}g protein
                      </p>
                    </div>
                  </button>
                  <div className="px-4 pb-4">
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark && onRemoveBookmark(id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-full border border-stone-200 text-sm font-medium text-stone-700 hover:border-red-300 hover:text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <X size={14} /> Remove
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

export default Profile
