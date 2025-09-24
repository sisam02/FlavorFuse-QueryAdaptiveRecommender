import React from "react";
import { Search } from "lucide-react";
import axios from "axios";

const SearchBar = ({
  ingredientQuery,
  setIngredientQuery,
  nutritionQuery,
  setNutritionQuery,
  currentSearchType,
  setCurrentSearchType,
  setResults
}) => {
  const [loading, setLoading] = React.useState(false);

  const searchRecipes = async () => {
    setLoading(true);
    try {
      let response;

      // Call API depending on search type
      if (currentSearchType === "ingredients") {
        response = await axios.get("http://localhost:8000/recommend/text", {
          params: { query: ingredientQuery },
        });
      } else if (currentSearchType === "nutrition") {
        const params = {};
        for (let key in nutritionQuery) {
          params[key] = parseFloat(nutritionQuery[key]) || 0;
        }
        response = await axios.get("http://localhost:8000/recommend/nutrition", { params });
      }

      if (response?.data?.results) {
        // Normalize image_url and recipe_id
        const enrichedRecipes = response.data.results.map((r, i) => ({
          recipe_id: r.recipe_id ?? r.id ?? i,
          recipe_name: r.recipe_name ?? r.name ?? "Untitled Recipe",
          image_url: r.image_url ?? r.image ?? `http://localhost:8000/images/${r.recipe_id ?? r.id ?? i}.jpg`,
          ingredients_list: r.ingredients ?? r.ingredients_list ?? [],
          cooking_directions: r.cooking_directions ?? r.instructions ?? "",
          calories: r.calories ?? 0,
          protein: r.protein ?? 0,
          fat: r.fat ?? 0,
          carbs: r.carbs ?? r.carbohydrates ?? 0,
          fiber: r.fiber ?? 0,
          cholesterol: r.cholesterol ?? 0,
          sodium: r.sodium ?? 0,
        }));

        setResults(enrichedRecipes);
      }
    } catch (err) {
      console.error("Search error:", err);
      setResults([]);
    }
    setLoading(false);
  };

  return (
    <section className="py-16 bg-white">
      <div className="max-w-4xl mx-auto px-4">
        {/* Toggle Buttons */}
        <div className="flex justify-center mb-8">
          <div className="bg-gray-100 p-1 rounded-full">
            <button
              onClick={() => setCurrentSearchType("ingredients")}
              className={`px-6 py-3 rounded-full font-medium transition-all ${
                currentSearchType === "ingredients"
                  ? "bg-gradient-to-r from-orange-500 to-teal-500 text-white shadow-lg"
                  : "text-gray-600 hover:text-gray-800"
              }`}
            >
              Search by Ingredients
            </button>
            <button
              onClick={() => setCurrentSearchType("nutrition")}
              className={`px-6 py-3 rounded-full font-medium transition-all ${
                currentSearchType === "nutrition"
                  ? "bg-gradient-to-r from-orange-500 to-teal-500 text-white shadow-lg"
                  : "text-gray-600 hover:text-gray-800"
              }`}
            >
              Search by Nutrition
            </button>
          </div>
        </div>

        {/* Ingredients Search */}
        {currentSearchType === "ingredients" && (
          <div className="flex flex-col sm:flex-row gap-4 max-w-2xl mx-auto">
            <input
              type="text"
              value={ingredientQuery}
              onChange={(e) => setIngredientQuery(e.target.value)}
              placeholder="Enter ingredients (e.g., chicken, tomato, onion)"
              className="flex-1 px-6 py-4 border-2 border-gray-200 rounded-full focus:border-orange-300 focus:outline-none text-lg"
            />
            <button
              onClick={searchRecipes}
              className="px-8 py-4 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-full hover:shadow-xl transition-all flex items-center justify-center space-x-2 font-medium"
            >
              <Search size={20} />
              <span>Search</span>
            </button>
          </div>
        )}

        {/* Nutrition Search */}
        {currentSearchType === "nutrition" && (
          <div className="max-w-2xl mx-auto bg-gray-50 p-6 rounded-xl shadow mt-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Object.keys(nutritionQuery).map((field) => (
                <div key={field}>
                  <label className="block text-sm font-medium text-gray-700 capitalize">{field}</label>
                  <input
                    type="number"
                    value={nutritionQuery[field] || ""}
                    onChange={(e) => setNutritionQuery(prev => ({ ...prev, [field]: e.target.value }))}
                    placeholder="e.g., 300"
                    className="mt-1 px-4 py-2 w-full border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                </div>
              ))}
            </div>
            <div className="mt-6 text-center">
              <button
                onClick={searchRecipes}
                className="px-8 py-3 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-full hover:shadow-lg transition-all flex items-center justify-center space-x-2 font-medium mx-auto"
              >
                <Search size={20} />
                <span>Search</span>
              </button>
            </div>
          </div>
        )}

        {loading && <p className="text-center mt-4">Loading recipes...</p>}
      </div>
    </section>
  );
};

export default SearchBar;

