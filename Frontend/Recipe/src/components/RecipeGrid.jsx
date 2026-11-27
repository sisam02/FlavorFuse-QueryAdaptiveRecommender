



import React, { useEffect, useRef } from 'react';
import RecipeCard from './RecipeCard';
import RecipeModal from "./RecipeModal";

const RecipeGrid = ({ recipesData = [], bookmarkedRecipes = [], toggleBookmark, onRecipeClick, selectedRecipe, onCloseModal, autoScroll = true }) => {
  const recipeRef = useRef(null);

  // Scroll to new results (e.g. after a search), but not when the page first loads.
  useEffect(() => {
    if (autoScroll && recipesData.length > 0 && recipeRef.current) {
      recipeRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [recipesData, autoScroll]);

  const validRecipes = recipesData.filter(
    (recipe) =>
      recipe &&
      recipe.recipe_id &&
      recipe.recipe_name &&
      (recipe.image_url || recipe.recipe_id) // must have at least an image ref
  );

  if (validRecipes.length === 0) {
    return (
      <div className="text-center py-16">
        <div className="text-6xl mb-4">🔍</div>
        <p className="text-xl text-gray-600">No valid recipes found. Try different search terms!</p>
      </div>
    );
  }

  return (
    <>
    <div
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 pt-16"
      ref={recipeRef}
    >

      {validRecipes.map((recipe, index) => (
        <RecipeCard
          key={recipe.recipe_id || index}
          recipe={recipe}
          isBookmarked={bookmarkedRecipes.includes(recipe.recipe_id)}
          toggleBookmark={toggleBookmark}
          onRecipeClick={onRecipeClick} // 👉 Pass down
        />
        
      ))}
    </div>

      
      


    {selectedRecipe && (
  <RecipeModal
    recipe={selectedRecipe}
    onClose={onCloseModal} // use the prop
    toggleBookmark={toggleBookmark}
    isBookmarked={bookmarkedRecipes.includes(selectedRecipe.recipe_id)} // correct prop
  />
)}

    
      </>

  );
};

export default RecipeGrid;






