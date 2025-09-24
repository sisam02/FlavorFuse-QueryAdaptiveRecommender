const mongoose = require("mongoose")

const recipeSchema = new mongoose.Schema(
  {
    recipe_id: {
      type: String,
      required: true,
      unique: true,
    },
    recipe_name: {
      type: String,
      required: true,
    },
    image_url: {
      type: String,
      default: "",
    },
    ingredients: [
      {
        type: String,
      },
    ],
    cooking_directions: {
      type: String,
      required: true,
    },
    calories: {
      type: Number,
      default: 0,
    },
    fat: {
      type: Number,
      default: 0,
    },
    carbohydrates: {
      type: Number,
      default: 0,
    },
    sodium: {
      type: Number,
      default: 0,
    },
    protein: {
      type: Number,
      default: 0,
    },
    cholesterol: {
      type: Number,
      default: 0,
    },
    fiber: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
)

module.exports = mongoose.model("Recipe", recipeSchema)
