import { useEffect, useState } from "react";
import { Heart, X, ImageOff } from "lucide-react";

const num = (v) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? "–" : Math.round(Number(v) * 10) / 10);

const NUTRITION = [
  ["calories", "Calories", ""],
  ["protein", "Protein", "g"],
  ["carbohydrates", "Carbs", "g"],
  ["fat", "Fat", "g"],
  ["fiber", "Fiber", "g"],
  ["cholesterol", "Cholesterol", "mg"],
  ["sodium", "Sodium", "mg"],
];

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Some recipes store their directions as the text of a Python dict: {'directions': u'...'}.
// Take the directions out of that wrapper, whatever quote style or u-prefix was used.
const unwrapDirections = (raw) => {
  let text = raw.trim();
  const m = text.match(/^\{\s*['"]directions['"]\s*:\s*u?(['"])([\s\S]*)\1\s*\}$/);
  if (m) text = m[2];
  return text.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\n/g, "\n");
};

// Steps are separated by line breaks and sometimes by a bare step number on its own line.
const toSteps = (raw) =>
  unwrapDirections(raw)
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        line !== "" &&
        !/^\d+\.?$/.test(line) && // a lone step number
        !/^(Prep|Cook|Ready In)$/i.test(line) &&
        !/^\d+\s*(h|m)?(\s+\d+\s*m)?$/i.test(line)
    );

// Bookmarking is owned by the parent (FlavorFusee.toggleBookmark), so the heart on a card and the
// button here share one state, one id (recipe_id) and one server call.
const RecipeModal = ({ recipe, onClose, isBookmarked = false, toggleBookmark }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    // capture phase + stopImmediatePropagation: Esc closes only this (topmost) dialog, not one behind it
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // keep the page behind from scrolling
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  if (!recipe) return null;

  let directionsStr = "";
  if (typeof recipe.cooking_directions === "string") directionsStr = recipe.cooking_directions;
  else if (recipe.cooking_directions?.directions) directionsStr = recipe.cooking_directions.directions;
  const steps = toSteps(directionsStr);

  let ingredients = [];
  if (Array.isArray(recipe.ingredients_list)) {
    ingredients = recipe.ingredients_list;
  } else if (typeof recipe.ingredients_list === "string") {
    try {
      ingredients = JSON.parse(recipe.ingredients_list.replace(/'/g, '"'));
    } catch {
      ingredients = recipe.ingredients_list.split(",").map((i) => i.trim());
    }
  }

  const imageUrl = recipe.image_url || `http://localhost:8000/images/${recipe.recipe_id}.jpg`;

  return (
    <div
      className="fixed inset-0 z-[60] bg-stone-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={recipe.recipe_name}
    >
      <div
        className="bg-white w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-lift relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 z-10 grid place-items-center w-9 h-9 rounded-full bg-white/90 shadow text-stone-700 hover:bg-stone-100"
        >
          <X size={20} />
        </button>

        <div className="grid md:grid-cols-5">
          {/* Left: image + nutrition */}
          <div className="md:col-span-2 bg-stone-50 md:rounded-l-3xl">
            <div className="relative aspect-[4/3] bg-stone-200 overflow-hidden rounded-t-3xl md:rounded-tr-none">
              {imgFailed ? (
                <div className="absolute inset-0 grid place-items-center text-stone-400">
                  <ImageOff size={40} />
                </div>
              ) : (
                <img
                  src={imageUrl}
                  alt={recipe.recipe_name}
                  className="absolute inset-0 w-full h-full object-cover"
                  onError={() => setImgFailed(true)}
                />
              )}
            </div>

            <div className="p-6">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500 mb-3">
                Nutrition per serving
              </h3>
              <dl className="grid grid-cols-2 gap-2">
                {NUTRITION.map(([key, label, unit]) => (
                  <div key={key} className="bg-white border border-stone-200 rounded-xl px-3 py-2">
                    <dt className="text-xs text-stone-500">{label}</dt>
                    <dd className="font-semibold text-stone-900">
                      {num(recipe[key])}
                      <span className="text-xs font-normal text-stone-500">{num(recipe[key]) === "–" ? "" : unit}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          {/* Right: title, ingredients, directions */}
          <div className="md:col-span-3 p-6 md:p-8">
            <h2 className="text-2xl font-bold text-stone-900 leading-tight pr-10">{recipe.recipe_name}</h2>

            <button
              onClick={() => toggleBookmark && toggleBookmark(recipe.recipe_id)}
              aria-pressed={isBookmarked}
              className={`mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold border transition-colors ${
                isBookmarked
                  ? "bg-red-500 border-red-500 text-white hover:bg-red-600"
                  : "bg-white border-stone-300 text-stone-800 hover:border-red-400 hover:text-red-600"
              }`}
            >
              <Heart size={16} fill={isBookmarked ? "currentColor" : "none"} />
              {isBookmarked ? "Saved" : "Save recipe"}
            </button>

            <section className="mt-8">
              <h3 className="text-lg font-semibold text-stone-900 mb-3">Ingredients</h3>
              {ingredients.length ? (
                <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-stone-700">
                  {ingredients.map((item, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="mt-2 w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" aria-hidden="true" />
                      {cap(item)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-stone-500">No ingredient list available.</p>
              )}
            </section>

            <section className="mt-8">
              <h3 className="text-lg font-semibold text-stone-900 mb-3">Directions</h3>
              {steps.length ? (
                <ol className="space-y-3">
                  {steps.map((step, idx) => (
                    <li key={idx} className="flex gap-3 text-stone-700">
                      <span className="grid place-items-center w-6 h-6 rounded-full bg-orange-100 text-orange-700 text-xs font-semibold shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{cap(step)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-stone-500">No directions provided.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RecipeModal;
