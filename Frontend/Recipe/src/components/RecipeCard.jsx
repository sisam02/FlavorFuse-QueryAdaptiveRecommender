import React, { useState } from 'react';
import { Heart, Check, X, ImageOff } from 'lucide-react';

const round = (v) => (v === null || v === undefined || isNaN(Number(v)) ? '–' : Math.round(Number(v)));

const Stat = ({ value, unit, label }) => (
  <div className="text-center">
    <p className="text-base font-semibold text-stone-900 leading-none">
      {round(value)}
      <span className="text-xs font-normal text-stone-500">{unit}</span>
    </p>
    <p className="text-[11px] uppercase tracking-wide text-stone-500 mt-1">{label}</p>
  </div>
);

const RecipeCard = ({ recipe, isBookmarked, toggleBookmark, onRecipeClick }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const imageUrl = recipe.image_url || `http://localhost:8000/images/${recipe?.recipe_id}.jpg`;
  const match = recipe.match; // present on /recommend/hybrid results
  const hasLimits = match && match.constraints.length > 0;

  return (
    <article className="group bg-white rounded-2xl overflow-hidden border border-stone-200 shadow-card hover:shadow-lift hover:-translate-y-1 transition-all duration-200 flex flex-col">
      <div className="relative aspect-[4/3] bg-stone-100">
        {imgFailed ? (
          <div className="absolute inset-0 grid place-items-center text-stone-300" aria-hidden="true">
            <ImageOff size={36} />
          </div>
        ) : (
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            onError={() => setImgFailed(true)}
          />
        )}

        <button
          type="button"
          onClick={() => toggleBookmark(recipe.recipe_id)}
          aria-label={isBookmarked ? `Remove ${recipe.recipe_name} from saved` : `Save ${recipe.recipe_name}`}
          aria-pressed={isBookmarked}
          className={`absolute top-3 right-3 grid place-items-center w-9 h-9 rounded-full shadow transition-colors ${
            isBookmarked ? 'bg-red-500 text-white' : 'bg-white/90 text-stone-700 hover:text-red-500'
          }`}
        >
          <Heart size={18} fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>

        {hasLimits && (
          <span
            className={`absolute bottom-3 left-3 px-2.5 py-1 rounded-full text-xs font-semibold shadow ${
              match.meets_all ? 'bg-teal-600 text-white' : 'bg-amber-400 text-amber-950'
            }`}
          >
            {match.meets_all ? 'Meets all your goals' : 'Closest match'}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => onRecipeClick && onRecipeClick(recipe)}
        className="p-5 flex-1 flex flex-col text-left focus-visible:outline-2 focus-visible:outline-orange-500"
      >
        <h3 className="text-lg font-semibold text-stone-900 leading-snug line-clamp-2 min-h-[3.25rem]">
          {recipe.recipe_name}
        </h3>

        <div className="grid grid-cols-4 gap-2 mt-3 py-3 border-y border-stone-100 w-full">
          <Stat value={recipe.calories} unit="" label="kcal" />
          <Stat value={recipe.protein} unit="g" label="protein" />
          <Stat value={recipe.carbohydrates} unit="g" label="carbs" />
          <Stat value={recipe.fat} unit="g" label="fat" />
        </div>

        {match && (
          <div className="mt-3 space-y-2 w-full">
            {match.matched_ingredients.length > 0 && (
              <p className="text-xs text-stone-600">
                <span className="font-semibold text-stone-800">Uses:</span> {match.matched_ingredients.join(', ')}
              </p>
            )}
            {hasLimits && (
              <ul className="flex flex-wrap gap-1.5">
                {match.constraints.map((c) => (
                  <li
                    key={`${c.nutrient}-${c.kind}`}
                    title={`This recipe: ${round(c.value)} ${c.unit}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${
                      c.met ? 'bg-teal-50 text-teal-800' : 'bg-amber-50 text-amber-900'
                    }`}
                  >
                    {c.met ? <Check size={12} aria-label="met" /> : <X size={12} aria-label="not met" />}
                    {c.label}
                    {!c.met && <span className="opacity-75">(has {round(c.value)})</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </button>
    </article>
  );
};

export default RecipeCard;
