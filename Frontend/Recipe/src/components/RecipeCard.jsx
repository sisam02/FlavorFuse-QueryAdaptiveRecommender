import React from 'react';
import { Heart } from 'lucide-react';

const RecipeCard = ({ recipe, isBookmarked, toggleBookmark, onRecipeClick }) => {
  const imageUrl = recipe.image_url  || `http://localhost:8000/images/${recipe?.recipe_id}.jpg`;


  const handleClick = () => {
    if (onRecipeClick) {
      onRecipeClick(recipe); // ✅ send recipe up
    }
  };

  return (
    

    <div className="bg-white rounded-2xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2"
    onClick={handleClick} // ✅ This is crucial
    >
      <div className="h-48 bg-gradient-to-br from-orange-200 to-teal-200 flex items-center justify-center relative">
        { <img
          src={imageUrl}
          alt={recipe.recipe_name}
          loading="lazy"
          className="w-full h-full object-cover"
          // onError={(e) => {
          //   e.target.onerror = null;
          //   e.target.src = 'http://localhost:8000/images/placeholder.jpg'; // fallback if image doesn't load
          // }}
        />  }

        <div
          onClick={() => onRecipeClick(recipe)}
          className="cursor-pointer hover:shadow-lg transition rounded-xl overflow-hidden bg-white"
        />



        <button
  onClick={(e) => {
    e.stopPropagation(); // Prevent triggering parent onClick
    toggleBookmark(recipe); // Pass full recipe
  }}
  className={`absolute top-4 right-4 p-2 rounded-full transition-all ${
    isBookmarked ? 'bg-red-500 text-white' : 'bg-white bg-opacity-90 text-gray-600 hover:text-red-500'
  }`}
>
  <Heart size={20} />
</button>

      </div>

      <div className="p-6">
        <h3 className="text-xl font-semibold text-gray-800 mb-2">{recipe.recipe_name}</h3>
        <div className="flex justify-between text-sm">
          <div className="text-center">
            <p className="font-semibold text-orange-500">{recipe.calories}</p>
            <p className="text-gray-500">calories</p>
          </div>
          <div className="text-center">
            <p className="font-semibold text-teal-500">{recipe.protein}</p>
            <p className="text-gray-500">protein</p>
          </div>
          <div className="text-center">
            <p className="font-semibold text-purple-500">{recipe.carbohydrates}g</p>
            <p className="text-gray-500">carbs</p>
          </div>
          <div className="text-center">
            <p className="font-semibold text-pink-500">{recipe.fat}g</p>
            <p className="text-gray-500">fat</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RecipeCard;





