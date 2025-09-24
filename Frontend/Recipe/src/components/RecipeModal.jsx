import { useState, useEffect } from "react";
import API from "../api"; // Axios instance with baseURL
import { Heart } from "lucide-react";

const RecipeModal = ({ recipe, onClose, currentUser, setCurrentUser, bookmarkedRecipes = [], onBookmarkUpdate }) => {
  const [isBookmarked, setIsBookmarked] = useState(false);

  // Normalize recipe ID
  const getRecipeId = (recipe) => {
    if (!recipe) return null;
    if (recipe._id) return recipe._id.toString();       // Mongo ObjectId → string
    if (recipe.recipe_id) return recipe.recipe_id;     // API field
    if (recipe.id) return recipe.id;                   // frontend fallback
    return null;
  };

  // Initialize bookmark state
  useEffect(() => {
    if (!recipe) return;
    const recipeId = getRecipeId(recipe);
    const isInLocalBookmarks = bookmarkedRecipes.includes(recipeId);
    const isInServerFavorites = currentUser?.favorites?.includes(recipeId);
    setIsBookmarked(isInLocalBookmarks || isInServerFavorites);
  }, [currentUser, recipe, bookmarkedRecipes]);

  if (!recipe) return null;

  


  //recent
const handleBookmark = async () => {
  if (!currentUser) {
    alert("Please login to bookmark recipes")
    return
  }

  const token = localStorage.getItem("token")
  if (!token) {
    alert("Please login to bookmark recipes")
    return
  }

  // Normalize recipe ID
  const recipeIdStr =
    recipe._id?.toString() || recipe.recipe_id?.toString() || recipe.id?.toString()

  if (!recipeIdStr) {
    alert("Recipe ID not found")
    return
  }


  try {
    let response

    if (isBookmarked) {
      // Remove bookmark
      response = await API.delete(`/auth/bookmark/${recipeIdStr}`, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      })
      setIsBookmarked(false)
      alert("Recipe removed from bookmarks!")
    } else {
      // Add bookmark
      //console.log(recipeIdStr);
      
      
      response = await API.post(
        "/auth/bookmark",
        { recipeId: recipeIdStr }, // must match backend
        { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json"} }
      )
      setIsBookmarked(true)
      alert("Recipe bookmarked!")
    }

    // Update currentUser favorites in parent state
    if (response?.data?.favorites) {
      setCurrentUser((prev) => ({ ...prev, favorites: response.data.favorites }))
      if (onBookmarkUpdate) onBookmarkUpdate(recipeIdStr, !isBookmarked)
    }
  } catch (err) {
    console.error("Bookmark error:", err)
    alert(err.response?.data?.detail || "Failed to update bookmark")
  }
}




  // Parse cooking directions into steps
  let directionsStr = "";
  if (recipe.cooking_directions) {
    if (typeof recipe.cooking_directions === "string") {
      directionsStr = recipe.cooking_directions;
    } else if (typeof recipe.cooking_directions === "object" && recipe.cooking_directions.directions) {
      directionsStr = recipe.cooking_directions.directions;
    }
  }
  if (!directionsStr) directionsStr = "No directions provided.";
  const steps = directionsStr
    .replace(/\\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        line !== "" &&
        !/^(Prep|Cook|Ready In)$/i.test(line) &&
        !/^\d+\s*(h|m)?(\s+\d+\s*m)?$/i.test(line)
    );

  // Parse ingredients
  const parseIngredients = () => {
    let items = [];
    if (Array.isArray(recipe.ingredients_list)) {
      items = recipe.ingredients_list;
    } else if (typeof recipe.ingredients_list === "string") {
      try {
        items = JSON.parse(recipe.ingredients_list.replace(/'/g, '"'));
      } catch {
        items = recipe.ingredients_list.split(",").map((i) => i.trim());
      }
    }
    return items;
  };

  return (
    <div className="fixed inset-0 bg-orange-50 bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto relative">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-black-700 hover:text-gray-900 text-2xl font-bold"
        >
          ⛌
        </button>

        {/* Recipe Image */}
        <div className="flex justify-center mt-6 mb-6">
          <img
            src={recipe.image_url || `http://localhost:8000/images/${recipe.recipe_id || "placeholder"}.jpg`}
            alt={recipe.recipe_name}
            className="h-60 w-110 object-cover rounded-xl"
          />
        </div>

        <div className="p-6 md:p-8">
          {/* Title & Bookmark */}
          <div className="text-center flex flex-col md:flex-row justify-center items-start md:items-center mb-6 gap-4">
            <h2 className="text-center text-xl font-semibold leading-tight text-gray-800">{recipe.recipe_name}</h2>
            <button
              onClick={handleBookmark}
              className={`px-4 py-2 rounded-lg font-semibold transition ${
                isBookmarked ? "bg-red-500 text-white hover:bg-red-600" : "bg-blue-500 text-white hover:bg-blue-600"
              }`}
            >
              {isBookmarked ? "Saved" : "Bookmark"}
            </button>
          </div>

          {/* Ingredients */}
          <div className="mb-6">
            <h3 className="text-xl font-semibold mb-2 text-center">Ingredients</h3>
            <ul className="list-disc list-inside space-y-1 max-h-48 overflow-y-auto text-gray-700 px-4 py-2 border border-gray-200 rounded-xl bg-gradient-to-br from-orange-50 to-teal-50 text-left">
              {parseIngredients().map((item, idx) => (
                <li key={idx}>{item.charAt(0).toUpperCase() + item.slice(1)}</li>
              ))}
            </ul>
          </div>

          {/* Cooking Directions */}
          <div className="mb-6">
            <h3 className="text-xl font-semibold mb-4 text-center text-gray-800">Cooking Directions</h3>
            <ol className="list-decimal list-inside space-y-2 max-h-64 overflow-y-auto text-left text-gray-700 px-4 py-3 border border-gray-200 rounded-xl bg-gradient-to-br from-teal-50 to-orange-50 mt-4">
              {steps.map((step, idx) => (
                <li key={idx}>{step.charAt(0).toUpperCase() + step.slice(1)}</li>
              ))}
            </ol>
          </div>

          {/* Nutrition Facts */}
          <div className="mb-6">
            <h3 className="text-xl font-semibold mb-4 text-center text-gray-800">Nutrition Facts</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-gray-700 text-sm px-4 py-3 border border-gray-200 rounded-xl bg-gradient-to-br from-teal-50 to-orange-50">
              <div className="p-2 bg-gray-100 rounded-lg text-center"><strong>Calories:</strong> {recipe.calories || "N/A"}</div>
              <div className="p-2 bg-gray-100 rounded-lg text-center"><strong>Protein:</strong> {recipe.protein || "N/A"}</div>
              <div className="p-2 bg-gray-100 rounded-lg text-center"><strong>Fat:</strong> {recipe.fat || "N/A"}</div>
              <div className="p-2 bg-gray-100 rounded-lg text-center"><strong>Carbs:</strong> {recipe.carbs || "N/A"}</div>
              <div className="p-2 bg-gray-100 rounded-lg text-center"><strong>Fiber:</strong> {recipe.fiber || "N/A"}</div>
              <div className="p-2 bg-gray-100 rounded-lg text-center"><strong>Cholesterol:</strong> {recipe.cholesterol || "N/A"}</div>
              <div className="p-2 bg-gray-100 rounded-lg text-center"><strong>Sodium:</strong> {recipe.sodium || "N/A"}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RecipeModal;




