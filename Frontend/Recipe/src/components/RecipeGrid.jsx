import React, { useEffect, useRef } from 'react';
import RecipeCard from './RecipeCard';

const RecipeGrid = ({
  recipesData = [],
  bookmarkedRecipes = [],
  toggleBookmark,
  onRecipeClick,
  autoScroll = true,
  loading = false,
}) => {
  const recipeRef = useRef(null);

  // Scroll to new results (e.g. after a search), but not when the page first loads.
  useEffect(() => {
    if (autoScroll && recipesData.length > 0 && recipeRef.current) {
      recipeRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [recipesData, autoScroll]);

  const validRecipes = recipesData.filter((recipe) => recipe && recipe.recipe_id && recipe.recipe_name);
  const saved = new Set(bookmarkedRecipes.map(String));

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true" aria-label="Loading recipes">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-white rounded-2xl border border-stone-200 overflow-hidden animate-pulse">
            <div className="aspect-[4/3] bg-stone-200" />
            <div className="p-5 space-y-3">
              <div className="h-5 bg-stone-200 rounded w-4/5" />
              <div className="h-12 bg-stone-100 rounded" />
              <div className="h-4 bg-stone-100 rounded w-2/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (validRecipes.length === 0) {
    return (
      <div className="text-center py-16 text-stone-600">
        <p className="text-lg font-medium text-stone-800">No recipes found</p>
        <p className="mt-1">Try different words, fewer ingredients, or looser nutrition limits.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6" ref={recipeRef}>
      {validRecipes.map((recipe) => (
        <RecipeCard
          key={recipe.recipe_id}
          recipe={recipe}
          isBookmarked={saved.has(String(recipe.recipe_id))}
          toggleBookmark={toggleBookmark}
          onRecipeClick={onRecipeClick}
        />
      ))}
    </div>
  );
};

export default RecipeGrid;
