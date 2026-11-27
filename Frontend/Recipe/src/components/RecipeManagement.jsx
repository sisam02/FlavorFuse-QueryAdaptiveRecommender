"use client"

import { useState, useEffect, useCallback } from "react"
import { ChevronLeft, ChevronRight, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react"
import adminApi, { errorMessage } from "../adminApi"

const NUTRIENT_FIELDS = [
  ["calories", "Calories (kcal)"],
  ["protein", "Protein (g)"],
  ["carbohydrates", "Carbs (g)"],
  ["fat", "Fat (g)"],
  ["fiber", "Fiber (g)"],
  ["cholesterol", "Cholesterol (mg)"],
  ["sodium", "Sodium (mg)"],
]

const EMPTY_FORM = {
  recipe_name: "",
  image_url: "",
  ingredients: "",
  cooking_directions: "",
  ...Object.fromEntries(NUTRIENT_FIELDS.map(([k]) => [k, ""])),
}

const imageFor = (r) =>
  /^https?:\/\//i.test(r.image_url || "") ? r.image_url : `http://localhost:8000/images/${r.recipe_id}.jpg`

// Stored as "['a', 'b']" (or already a list): shown one per line for editing.
const ingredientsToText = (value) => {
  if (Array.isArray(value)) return value.join("\n")
  const s = String(value || "").trim()
  if (!s.startsWith("[")) return s
  const items = [...s.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1] ?? m[2])
  return items.map((i) => i.replace(/\\'/g, "'")).join("\n")
}

// Existing recipes keep their directions as "{'directions': u'...'}"; edit just the text.
const directionsToText = (value) => {
  const s = String(value || "").trim()
  const m = s.match(/^\{\s*['"]directions['"]\s*:\s*u?(['"])([\s\S]*)\1\s*\}$/)
  return (m ? m[2] : s).replace(/\\'/g, "'").replace(/\\n/g, "\n")
}

const fieldClass =
  "mt-1 block w-full px-3 py-2 border border-stone-200 rounded-lg text-sm focus:border-orange-400 focus:ring-4 focus:ring-orange-100 focus:outline-none"

const RecipeManagement = () => {
  const [recipes, setRecipes] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [search, setSearch] = useState("")
  const [query, setQuery] = useState("") // the search that was actually run
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState("")
  const [deletingId, setDeletingId] = useState(null)

  const fetchRecipes = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await adminApi.get("/admin/recipes", { params: { page, limit: 20, search: query } })
      setRecipes(data.recipes)
      setTotal(data.total)
      setPages(data.pages)
      setError("")
    } catch (err) {
      setError(errorMessage(err, "Failed to load recipes"))
    } finally {
      setLoading(false)
    }
  }, [page, query])

  useEffect(() => {
    fetchRecipes()
  }, [fetchRecipes])

  const runSearch = (e) => {
    e.preventDefault()
    setPage(1)
    setQuery(search.trim())
  }

  const openAdd = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setFormError("")
    setShowForm(true)
  }

  const openEdit = (r) => {
    setEditing(r)
    setForm({
      recipe_name: r.recipe_name || "",
      image_url: /^https?:\/\//i.test(r.image_url || "") ? r.image_url : "",
      ingredients: ingredientsToText(r.ingredients_list),
      cooking_directions: directionsToText(r.cooking_directions),
      ...Object.fromEntries(NUTRIENT_FIELDS.map(([k]) => [k, r[k] == null ? "" : String(Math.round(r[k] * 100) / 100)])),
    })
    setFormError("")
    setShowForm(true)
  }

  const closeForm = () => {
    if (saving) return
    setShowForm(false)
    setEditing(null)
  }

  const change = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormError("")
    try {
      if (editing) {
        // Send the long text fields only if they were edited, so untouched ingredients and
        // directions keep their stored format exactly (ingredients containing commas stay intact).
        const payload = { ...form }
        if (form.ingredients === ingredientsToText(editing.ingredients_list)) delete payload.ingredients
        if (form.cooking_directions === directionsToText(editing.cooking_directions)) delete payload.cooking_directions
        await adminApi.put(`/admin/recipes/${editing.recipe_id}`, payload)
        setNotice(`Updated "${form.recipe_name}".`)
      } else {
        const { data } = await adminApi.post("/admin/recipes/create", form)
        setNotice(`Added "${data.recipe_name}" with ID ${data.recipe_id}.`)
        setSearch("")
        setQuery("")
        setPage(1)
      }
      setShowForm(false)
      setEditing(null)
      fetchRecipes()
    } catch (err) {
      setFormError(errorMessage(err, "Failed to save recipe"))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (r) => {
    if (!window.confirm(`Delete "${r.recipe_name}"? It is also removed from users' saved recipes. This cannot be undone.`)) return
    setDeletingId(r._id)
    try {
      await adminApi.delete(`/admin/recipes/delete/${r._id}`)
      setNotice(`Deleted "${r.recipe_name}".`)
      if (recipes.length === 1 && page > 1) setPage(page - 1)
      else fetchRecipes()
    } catch (err) {
      setNotice(errorMessage(err, "Failed to delete recipe"))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Recipes</h1>
          <p className="text-stone-600 mt-1">{loading ? "Loading…" : `${total.toLocaleString()} recipe${total === 1 ? "" : "s"}${query ? ` matching "${query}"` : ""}`}</p>
        </div>
        <button onClick={openAdd} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700">
          <Plus size={16} /> Add recipe
        </button>
      </div>

      <form onSubmit={runSearch} className="flex gap-2 mb-5 max-w-xl" role="search">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or ID…"
            aria-label="Search recipes"
            className="w-full pl-11 pr-4 py-2.5 bg-white border border-stone-200 rounded-full focus:border-orange-400 focus:ring-4 focus:ring-orange-100 focus:outline-none"
          />
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-full bg-stone-900 text-white text-sm font-medium hover:bg-stone-700">Search</button>
      </form>

      {notice && (
        <p className="mb-4 flex justify-between items-center bg-stone-100 text-stone-800 text-sm rounded-xl px-4 py-2.5" role="status">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss" className="text-stone-500 hover:text-stone-800"><X size={16} /></button>
        </p>
      )}

      {error ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 text-red-800" role="alert">
          <p>{error}</p>
          <button onClick={fetchRecipes} className="mt-3 px-4 py-1.5 rounded-full bg-white border border-red-200 text-sm font-medium hover:bg-red-100">Retry</button>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-16 text-stone-400"><Loader2 className="animate-spin" /></div>
      ) : recipes.length === 0 ? (
        <p className="text-center py-16 text-stone-500 bg-white border border-dashed border-stone-300 rounded-2xl">No recipes found.</p>
      ) : (
        <>
          <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-card">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Recipe</th>
                    <th className="px-5 py-3 font-medium">ID</th>
                    <th className="px-5 py-3 font-medium">Nutrition</th>
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {recipes.map((r) => (
                    <tr key={r._id} className="hover:bg-stone-50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <img src={imageFor(r)} alt="" loading="lazy" className="w-11 h-11 rounded-lg object-cover bg-stone-100 shrink-0" onError={(e) => { e.currentTarget.style.visibility = "hidden" }} />
                          <span className="font-medium text-stone-900">{r.recipe_name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-stone-600">{r.recipe_id}</td>
                      <td className="px-5 py-3 text-stone-600 whitespace-nowrap">
                        {Math.round(r.calories ?? 0)} kcal · {Math.round(r.protein ?? 0)}g protein
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <button onClick={() => openEdit(r)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-stone-700 hover:bg-stone-100">
                          <Pencil size={15} /> Edit
                        </button>
                        <button onClick={() => remove(r)} disabled={deletingId === r._id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-red-700 hover:bg-red-50 disabled:opacity-50">
                          <Trash2 size={15} /> Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-between mt-4 text-sm text-stone-600">
            <span>Page {page} of {pages}</span>
            <div className="flex gap-2">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40">
                <ChevronLeft size={16} /> Previous
              </button>
              <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40">
                Next <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-sm grid place-items-center p-4" onClick={closeForm} role="dialog" aria-modal="true">
          <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="bg-white rounded-3xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6 sm:p-8 shadow-lift space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-stone-900">{editing ? "Edit recipe" : "Add recipe"}</h2>
                <p className="text-sm text-stone-500">{editing ? `ID ${editing.recipe_id}` : "An ID is assigned automatically."}</p>
              </div>
              <button type="button" onClick={closeForm} aria-label="Close" className="p-1.5 rounded-full hover:bg-stone-100"><X size={20} /></button>
            </div>

            <label className="block text-sm font-medium text-stone-700">
              Recipe name
              <input name="recipe_name" value={form.recipe_name} onChange={change} required className={fieldClass} />
            </label>

            <label className="block text-sm font-medium text-stone-700">
              Image URL <span className="font-normal text-stone-500">(optional, must start with https://)</span>
              <input type="url" name="image_url" value={form.image_url} onChange={change} className={fieldClass} placeholder="https://…" />
            </label>

            <label className="block text-sm font-medium text-stone-700">
              Ingredients <span className="font-normal text-stone-500">(one per line)</span>
              <textarea name="ingredients" value={form.ingredients} onChange={change} rows={5} required className={fieldClass} placeholder={"2 cups flour\n1 egg\n1 cup milk, warmed"} />
            </label>

            <label className="block text-sm font-medium text-stone-700">
              Cooking directions
              <textarea name="cooking_directions" value={form.cooking_directions} onChange={change} rows={5} required className={fieldClass} />
            </label>

            <fieldset>
              <legend className="text-sm font-medium text-stone-700 mb-1">Nutrition per serving</legend>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {NUTRIENT_FIELDS.map(([key, label]) => (
                  <label key={key} className="block text-xs font-medium text-stone-600">
                    {label}
                    <input type="number" min="0" step="any" name={key} value={form[key]} onChange={change} className={fieldClass} />
                  </label>
                ))}
              </div>
            </fieldset>

            {formError && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5" role="alert">{formError}</p>}

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={closeForm} className="px-5 py-2.5 rounded-full border border-stone-300 text-sm font-medium hover:bg-stone-50">Cancel</button>
              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-60">
                {saving && <Loader2 size={16} className="animate-spin" />}
                {editing ? "Save changes" : "Add recipe"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default RecipeManagement
