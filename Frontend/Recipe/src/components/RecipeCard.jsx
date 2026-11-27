import React from 'react';
import { Heart, Check, X } from 'lucide-react';

const round = (v) => (v === null || v === undefined || isNaN(Number(v)) ? '–' : Math.round(Number(v)));

const RecipeCard = ({ recipe, isBookmarked, toggleBookmark, onRecipeClick }) => {
  const imageUrl = recipe.image_url || `http://localhost:8000/images/${recipe?.recipe_id}.jpg`;
  const match = recipe.match; // present on /recommend/hybrid results

  return (
    <div
      className="bg-white rounded-2xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2 cursor-pointer flex flex-col"
      onClick={() => onRecipeClick && onRecipeClick(recipe)}
    >
      <div className="h-48 bg-gradient-to-br from-orange-200 to-teal-200 flex items-center justify-center relative">
        <img
          src={imageUrl}
          alt={recipe.recipe_name}
          loading="lazy"
          className="w-full h-full object-cover"
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />

        <button
          onClick={(e) => {
            e.stopPropagation(); // don't open the recipe
            toggleBookmark(recipe);
          }}
          aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark recipe'}
          className={`absolute top-4 right-4 p-2 rounded-full transition-all ${
            isBookmarked ? 'bg-red-500 text-white' : 'bg-white bg-opacity-90 text-gray-600 hover:text-red-500'
          }`}
        >
          <Heart size={20} />
        </button>

        {match && match.constraints.length > 0 && (
          <span
            className={`absolute top-4 left-4 px-3 py-1 rounded-full text-xs font-semibold shadow ${
              match.meets_all ? 'bg-teal-500 text-white' : 'bg-amber-400 text-amber-950'
            }`}
          >
            {match.meets_all ? 'Meets all limits' : 'Closest match'}
          </span>
        )}
      </div>

      <div className="p-6 flex-1 flex flex-col">
        <h3 className="text-xl font-semibold text-gray-800 mb-2">{recipe.recipe_name}</h3>
        <div className="flex justify-between text-sm">
          <div className="text-center">
            <p className="font-semibold text-orange-500">{round(recipe.calories)}</p>
            <p className="text-gray-500">calories</p>
          </div>
          <div className="text-center">
            <p className="font-semibold text-teal-500">{round(recipe.protein)}g</p>
            <p className="text-gray-500">protein</p>
          </div>
          <div className="text-center">
            <p className="font-semibold text-purple-500">{round(recipe.carbohydrates)}g</p>
            <p className="text-gray-500">carbs</p>
          </div>
          <div className="text-center">
            <p className="font-semibold text-pink-500">{round(recipe.fat)}g</p>
            <p className="text-gray-500">fat</p>
          </div>
        </div>

        {match && (
          <div className="mt-4 pt-4 border-t border-gray-100 space-y-2">
            {match.matched_ingredients.length > 0 && (
              <p className="text-xs text-gray-600">
                <span className="font-semibold">Has:</span> {match.matched_ingredients.join(', ')}
              </p>
            )}
            {match.constraints.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {match.constraints.map((c) => (
                  <span
                    key={`${c.nutrient}-${c.kind}`}
                    title={`This recipe: ${c.value} ${c.unit}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${
                      c.met ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {c.met ? <Check size={12} /> : <X size={12} />}
                    {c.label}
                    {!c.met && <span className="opacity-75">({round(c.value)})</span>}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default RecipeCard;
