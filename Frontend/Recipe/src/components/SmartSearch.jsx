import { useEffect, useRef, useState } from "react"
import axios from "axios"
import { Search, Plus, X, Loader2, Info, SlidersHorizontal, ChevronDown } from "lucide-react"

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

const field =
  "px-3 py-2 rounded-lg border border-stone-200 bg-white text-sm focus:border-orange-400 focus:ring-4 focus:ring-orange-100 focus:outline-none"

/**
 * One search for ingredients AND nutrition limits, served by POST /recommend/hybrid.
 * Either part may be left empty. Clicking a preset runs the search straight away.
 */
const SmartSearch = ({ onResults }) => {
  const [ingredients, setIngredients] = useState("")
  const [limits, setLimits] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [warming, setWarming] = useState(false)
  const [showGoals, setShowGoals] = useState(false)
  const timer = useRef(null)
  const inputRef = useRef(null)

  // The recipe index takes ~25 s to build after the server starts: say so instead of failing.
  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const { data } = await axios.get(`${API_BASE}/recommend/hybrid/status`)
        if (cancelled) return
        setWarming(!data.ready)
        if (!data.ready) timer.current = setTimeout(check, 3000)
      } catch {
        if (!cancelled) setWarming(false) // backend unreachable: the search itself will explain
      }
    }
    check()
    return () => {
      cancelled = true
      clearTimeout(timer.current)
    }
  }, [])

  const run = async (text, list) => {
    const constraints = list
      .filter((l) => Number(l.value) > 0)
      .map(({ nutrient, kind, value }) => ({ nutrient, kind, value: Number(value) }))
    if (!text.trim() && constraints.length === 0) {
      setError("Enter some ingredients, a nutrition limit, or both.")
      return
    }
    setError("")
    setLoading(true)
    try {
      const res = await axios.post(`${API_BASE}/recommend/hybrid`, { ingredients: text, constraints, k: 12 })
      onResults(res.data.results, res.data.meta)
    } catch (err) {
      setError(err.response?.data?.detail || "Could not reach the recommender. Is the backend running?")
    } finally {
      setLoading(false)
    }
  }

  const isActive = (p) =>
    limits.some((l) => l.nutrient === p.nutrient && l.kind === p.kind && Number(l.value) === p.value)

  const togglePreset = (p) => {
    // a preset replaces any limit on the same nutrient, and clicking an active one removes it
    const others = limits.filter((l) => l.nutrient !== p.nutrient)
    const next = isActive(p) ? others : [...others, { ...p, id: crypto.randomUUID() }]
    setLimits(next)
    run(ingredients, next)
  }

  const addBlank = () =>
    setLimits((prev) => [...prev, { id: crypto.randomUUID(), nutrient: "calories", kind: "max", value: "" }])
  const updateLimit = (id, f, v) => setLimits((prev) => prev.map((l) => (l.id === id ? { ...l, [f]: v } : l)))
  const removeLimit = (id) => setLimits((prev) => prev.filter((l) => l.id !== id))

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        run(ingredients, limits)
      }}
      className="max-w-3xl mx-auto bg-white rounded-3xl border border-stone-200 shadow-lift p-5 sm:p-7 space-y-5"
    >
      {warming && (
        <p
          className="flex items-center gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2"
          role="status"
        >
          <Loader2 size={16} className="animate-spin shrink-0" />
          Getting the recipe index ready. Your first search will work in a few seconds.
        </p>
      )}

      <div>
        <label htmlFor="ingredients" className="block text-sm font-semibold text-stone-800 mb-2">
          Search by ingredient or recipe name
        </label>
        <div className="relative">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input
            id="ingredients"
            type="text"
            value={ingredients}
            ref={inputRef}
            onChange={(e) => setIngredients(e.target.value)}
            placeholder="chicken, garlic, spinach, or carrot cake"
            className="w-full pl-11 pr-12 py-3.5 text-lg border border-stone-200 rounded-2xl focus:border-orange-400 focus:ring-4 focus:ring-orange-100 focus:outline-none"
          />
          {ingredients && (
            <button
              type="button"
              onClick={() => {
                setIngredients("")
                setError("")
                inputRef.current?.focus()
              }}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 grid place-items-center w-8 h-8 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100"
            >
              <X size={18} />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-xs text-stone-500">Separate ingredients with commas, or type a dish name.</p>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowGoals((v) => !v)}
          aria-expanded={showGoals || limits.length > 0}
          className="inline-flex items-center gap-2 text-sm font-semibold text-stone-800 hover:text-orange-700"
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          {limits.length > 0 ? `Nutrition goals (${limits.length})` : "Add nutrition goals"}
          <span className="font-normal text-stone-500">(optional)</span>
          <ChevronDown
            size={16}
            className={`transition-transform ${showGoals || limits.length > 0 ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>

        {(showGoals || limits.length > 0) && (
          <div className="mt-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-stone-500">Per serving. Pick a quick goal or set your own.</span>
          <button
            type="button"
            onClick={addBlank}
            className="inline-flex items-center gap-1 text-sm font-medium text-orange-700 hover:text-orange-800"
          >
            <Plus size={16} /> Custom limit
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Quick goals">
          {PRESETS.map((p) => {
            const on = isActive(p)
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={on}
                onClick={() => togglePreset(p)}
                title={`${NUTRIENTS[p.nutrient].label} ${KINDS[p.kind]} ${p.value} ${NUTRIENTS[p.nutrient].unit}`}
                className={`px-3.5 py-1.5 text-sm rounded-full border transition-colors ${
                  on
                    ? "bg-teal-600 border-teal-600 text-white"
                    : "bg-white border-stone-200 text-stone-700 hover:border-teal-400 hover:text-teal-700"
                }`}
              >
                {p.label}
              </button>
            )
          })}
        </div>

        {limits.length > 0 && (
          <div className="space-y-2 mt-3">
            {limits.map((l) => (
              <div key={l.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-stone-50 rounded-xl p-2">
                <select
                  aria-label="Nutrient"
                  value={l.nutrient}
                  onChange={(e) => updateLimit(l.id, "nutrient", e.target.value)}
                  className={field}
                >
                  {Object.entries(NUTRIENTS).map(([key, n]) => (
                    <option key={key} value={key}>{n.label}</option>
                  ))}
                </select>
                <select
                  aria-label="Limit type"
                  value={l.kind}
                  onChange={(e) => updateLimit(l.id, "kind", e.target.value)}
                  className={field}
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
                  className={`${field} w-28`}
                />
                <span className="text-sm text-stone-500 w-10">{NUTRIENTS[l.nutrient].unit}</span>
                <button
                  type="button"
                  onClick={() => removeLimit(l.id)}
                  aria-label="Remove limit"
                  className="ml-auto p-2 text-stone-400 hover:text-red-600"
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-700 bg-red-50 rounded-xl px-4 py-2" role="alert">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3.5 bg-orange-600 text-white rounded-2xl font-semibold hover:bg-orange-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
      >
        {loading ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
        {loading ? "Finding recipes…" : "Find recipes"}
      </button>
    </form>
  )
}

/** Summary above the results: what the recommender did and how many results meet every limit. */
export const SearchSummary = ({ meta }) => {
  if (!meta) return null
  const ingredientShare = meta.alpha != null ? Math.round(meta.alpha * 100) : null
  const warn = meta.fully_satisfiable === false
  return (
    <div
      className={`mb-8 flex gap-3 rounded-2xl border px-5 py-4 ${
        warn ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-teal-50 border-teal-200 text-teal-900"
      }`}
    >
      <Info size={20} className="shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-medium">{meta.message}</p>
        {ingredientShare != null && (
          <div className="mt-2 max-w-sm">
            <div className="flex justify-between text-xs opacity-80 mb-1">
              <span>Ingredients {ingredientShare}%</span>
              <span>Nutrition {100 - ingredientShare}%</span>
            </div>
            <div
              className="h-1.5 rounded-full bg-black/10 overflow-hidden"
              title="How much weight this search gave each part"
            >
              <div
                className={`h-full rounded-full ${warn ? "bg-amber-600" : "bg-teal-600"}`}
                style={{ width: `${ingredientShare}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default SmartSearch
