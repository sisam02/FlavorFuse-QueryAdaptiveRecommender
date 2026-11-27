const mongoose = require("mongoose");

// Same collection and field names as the recipe API (backend/recipes) and the recommender read:
// recipe_id is a number, ingredients are stored as a Python-style list string in ingredients_list.
const num = { type: Number, default: 0, min: 0 };

const recipeSchema = new mongoose.Schema(
  {
    recipe_id: { type: Number, required: true, unique: true },
    recipe_name: { type: String, required: true, trim: true },
    image_url: { type: String, default: "" },
    ingredients_list: { type: String, default: "[]" },
    cooking_directions: { type: String, required: true },
    calories: num,
    fat: num,
    carbohydrates: num,
    sodium: num,
    protein: num,
    cholesterol: num,
    fiber: num,
  },
  { timestamps: true, collection: "recipes" },
);

module.exports = mongoose.model("Recipe", recipeSchema);
