const express = require("express");
const router = express.Router();
const Recipe = require("../model/Recipe"); 
const mongoose = require("mongoose"); 

router.get("/", async (req, res) => {
  try {
   const recipes = await Recipe.find().limit(30).sort({ createdAt: -1 }); 

    res.json(recipes);
  } catch (err) {
    console.error("Error fetching recipes:", err);
    res.status(500).json({ detail: "Failed to fetch recipes" });
  }
});


router.post("/", async (req, res) => {
  try {
    const {
      recipe_id,
      recipe_name,
      image_url,
      ingredients,
      cooking_directions,
      calories,
      fat,
      carbohydrates,
      sodium,
      protein,
      cholesterol,
      fiber,
    } = req.body;

    // Convert ingredients string -> array if needed
    const ingredientsArray = Array.isArray(ingredients)
      ? ingredients
      : ingredients.split(",").map((i) => i.trim());

    const newRecipe = new Recipe({
      recipe_id,
      recipe_name,
      image_url,
      ingredients: ingredientsArray,
      cooking_directions,
      calories,
      fat,
      carbohydrates,
      sodium,
      protein,
      cholesterol,
      fiber,
    });

    await newRecipe.save();
    res.status(201).json({ message: "Recipe added successfully", recipe: newRecipe });
  } catch (err) {
    console.error("Error adding recipe:", err);
    res.status(500).json({ detail: "Failed to add recipe" });
  }
});
// POST /admin/recipes
router.post("/create", async (req, res) => {
  try {
    const {
      recipe_id,
      recipe_name,
      image_url,
      ingredients,
      cooking_directions,
      calories,
      fat,
      carbohydrates,
      sodium,
      protein,
      cholesterol,
      fiber,
    } = req.body;

    // Check if recipe already exists
    const existingRecipe = await Recipe.findOne({ recipe_id });
    if (existingRecipe) {
      return res.status(400).json({ detail: "Recipe with this ID already exists" });
    }

    const newRecipe = new Recipe({
      recipe_id,
      recipe_name,
      image_url,
      ingredients: Array.isArray(ingredients) ? ingredients : ingredients.split(",").map(i => i.trim()),
      cooking_directions,
      calories: Number(calories),
      fat: Number(fat),
      carbohydrates: Number(carbohydrates),
      sodium: Number(sodium),
      protein: Number(protein),
      cholesterol: Number(cholesterol),
      fiber: Number(fiber),
    });

    await newRecipe.save();
    res.status(201).json(newRecipe); // return the newly created recipe
  } catch (err) {
    console.error("Error adding recipe:", err);
    res.status(500).json({ detail: "Failed to add recipe" });
  }
});


router.put("/:recipe_id", async (req, res) => {
  try {
    const { recipe_id } = req.params;
    const updateData = { ...req.body };

    // Convert ingredients string -> array if needed
    if (updateData.ingredients && !Array.isArray(updateData.ingredients)) {
      updateData.ingredients = updateData.ingredients.split(",").map((i) => i.trim());
    }

    const updatedRecipe = await Recipe.findOneAndUpdate(
      { recipe_id },
      updateData,
      { new: true }
    );

    if (!updatedRecipe) {
      return res.status(404).json({ detail: "Recipe not found" });
    }

    res.json({ message: "Recipe updated successfully", recipe: updatedRecipe });
  } catch (err) {
    console.error("Error updating recipe:", err);
    res.status(500).json({ detail: "Failed to update recipe" });
  }
});



router.delete("/delete/:id", async (req, res) => {
  try {
    const { id } = req.params;
    console.log("Received _id param:", id);

    // Convert string to ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ detail: "Invalid _id format" });
    }

    const deletedRecipe = await Recipe.findByIdAndDelete(id);

    if (!deletedRecipe) {
      return res.status(404).json({ detail: "Recipe not found" });
    }

    res.json({ message: "Recipe deleted successfully" });
  } catch (err) {
    console.error("Error deleting recipe:", err);
    res.status(500).json({ detail: "Failed to delete recipe" });
  }
});

module.exports = router;
