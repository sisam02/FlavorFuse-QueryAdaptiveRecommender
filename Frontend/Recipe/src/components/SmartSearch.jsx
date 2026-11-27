import { useState } from "react"
import axios from "axios"
import { Search, Plus, X, Sparkles } from "lucide-react"

const API_BASE = "http://localhost:8000"

const NUTRIENTS = {
  calories: { label: "Calories", unit: "kcal" },
  protein: { label: "Protein", unit: "g" },
  fat: { label: "Fat", unit: "g" },
  carbohydrates: { label: "Carbs", unit: "g" },
  fiber: { label: "Fiber", unit: "g" },
  cholesterol: { label: "Cholesterol", unit: "mg" },
  sodium: { label: "Sodium", unit: "mg" },
}

const KINDS = { max: "at most", min: "at least", target: "about" }

const PRESETS = [
  { label: "Low calorie", nutrient: "calories", kind: "max", value: 400 },
  { label: "High protein", nutrient: "protein", kind: "min", value: 25 },
  { label: "Low sodium", nutrient: "sodium", kind: "max", value: 600 },
  { label: "Low fat", nutrient: "fat", kind: "max", value: 10 },
  { label: "High fiber", nutrient: "fiber", kind: "min", value: 5 },
  { label: "Low carb", nutrient: "carbohydrates", kind: "max", value: 20 },
]

/**
 * One search for ingredients AND nutrition limits, served by POST /recommend/hybrid.
 * Either part may be left empty. The backend balances the two per search and explains
 * each result (which limits it meets, which of your ingredients it has).
 */
const SmartSearch = ({ onResults }) => {
  const [ingredients, setIngredients] = useState("")
  const [limits, setLimits] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  const addLimit = (limit = { nutrient: "calories", kind: "max", value: "" }) =>
    setLimits((prev) => {
      // a preset replaces an existing limit on the same nutrient instead of duplicating it
      const others = limit.value !== "" ? prev.filter((l) => l.nutrient !== limit.nutrient) : prev
      return [...others, { ...limit, id: crypto.randomUUID() }]
    })

  const updateLimit = (id, field, value) =>
    setLimits((prev) => prev.map((l) => (l.id === id ? { ...l, [field]: value } : l)))

  const removeLimit = (id) => setLimits((prev) => prev.filter((l) => l.id !== id))

  const search = async (e) => {
    e?.preventDefault()
    const constraints = limits
      .filter((l) => Number(l.value) > 0)
      .map(({ nutrient, kind, value }) => ({ nutrient, kind, value: Number(value) }))
    if (!ingredients.trim() && constraints.length === 0) {
      setError("Enter some ingredients, a nutrition limit, or both.")
      return
    }
    setError("")
    setLoading(true)
    try {
      const res = await axios.post(`${API_BASE}/recommend/hybrid`, { ingredients, constraints, k: 12 })
      onResults(res.data.results, res.data.meta)
    } catch (err) {
      setError(err.response?.data?.detail || "Could not reach the recommender. Is the backend running?")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={search} className="max-w-3xl mx-auto bg-white rounded-3xl shadow-xl p-6 sm:p-8 space-y-6">
      <div>
        <label htmlFor="ingredients" className="block text-sm font-semibold text-gray-700 mb-2">
          Ingredients you want to use
        </label>
        <input
          id="ingredients"
          type="text"
          value={ingredients}
          onChange={(e) => setIngredients(e.target.value)}
          placeholder="e.g. chicken, garlic, spinach"
          className="w-full px-5 py-3 border-2 border-gray-200 rounded-full focus:border-orange-300 focus:outline-none text-lg"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-semibold text-gray-700">Nutrition limits (per serving)</span>
          <button
            type="button"
            onClick={() => addLimit()}
            className="flex items-center gap-1 text-sm font-medium text-orange-600 hover:text-orange-700"
          >
            <Plus size={16} /> Add limit
          </button>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => addLimit(p)}
              className="px-3 py-1 text-sm rounded-full border border-teal-200 text-teal-700 hover:bg-teal-50"
              title={`${NUTRIENTS[p.nutrient].label} ${KINDS[p.kind]} ${p.value} ${NUTRIENTS[p.nutrient].unit}`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {limits.length === 0 && (
          <p className="text-sm text-gray-500">No limits: recipes are ranked by ingredients only.</p>
        )}

        <div className="space-y-2">
          {limits.map((l) => (
            <div key={l.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-gray-50 rounded-xl p-2">
              <select
                aria-label="Nutrient"
                value={l.nutrient}
                onChange={(e) => updateLimit(l.id, "nutrient", e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-300 bg-white"
              >
                {Object.entries(NUTRIENTS).map(([key, n]) => (
                  <option key={key} value={key}>{n.label}</option>
                ))}
              </select>
              <select
                aria-label="Limit type"
                value={l.kind}
                onChange={(e) => updateLimit(l.id, "kind", e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-300 bg-white"
              >
                {Object.entries(KINDS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
              <input
                aria-label="Value"
                type="number"
                min="0"
                step="any"
                value={l.value}
                onChange={(e) => updateLimit(l.id, "value", e.target.value)}
                placeholder="value"
                className="w-28 px-3 py-2 rounded-lg border border-gray-300"
              />
              <span className="text-sm text-gray-500 w-10">{NUTRIENTS[l.nutrient].unit}</span>
              <button
                type="button"
                onClick={() => removeLimit(l.id)}
                aria-label="Remove limit"
                className="ml-auto p-2 text-gray-400 hover:text-red-500"
              >
                <X size={18} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-full hover:shadow-xl transition-all flex items-center justify-center gap-2 font-medium disabled:opacity-60"
      >
        {loading ? <Sparkles size={20} className="animate-spin" /> : <Search size={20} />}
        <span>{loading ? "Finding recipes…" : "Find recipes"}</span>
      </button>
    </form>
  )
}

/** Summary above the results: what the recommender did and how many results meet every limit. */
export const SearchSummary = ({ meta }) => {
  if (!meta) return null
  const ingredientShare = meta.alpha != null ? Math.round(meta.alpha * 100) : null
  const tone = meta.fully_satisfiable === false
    ? "bg-amber-50 border-amber-200 text-amber-800"
    : "bg-teal-50 border-teal-200 text-teal-800"
  return (
    <div className={`max-w-3xl mx-auto mt-8 border rounded-2xl px-5 py-4 ${tone}`}>
      <p className="font-medium">{meta.message}</p>
      {ingredientShare != null && (
        <p className="text-sm mt-1 opacity-80">
          Balance chosen for this search: {ingredientShare}% ingredients · {100 - ingredientShare}% nutrition
        </p>
      )}
    </div>
  )
}

export default SmartSearch
