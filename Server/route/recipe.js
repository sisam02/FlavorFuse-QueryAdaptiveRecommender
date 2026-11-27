const express = require("express");
const mongoose = require("mongoose");
const Recipe = require("../model/Recipe");
const User = require("../model/User");
const authenticateAdmin = require("../middleware/adminAuth");

const router = express.Router();
router.use(authenticateAdmin); // every route here changes or exposes the recipe collection

const NUTRIENTS = ["calories", "fat", "carbohydrates", "sodium", "protein", "cholesterol", "fiber"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "a, b" or ["a", "b"] -> the Python-style list string the rest of the app stores: ['a', 'b']
function toIngredientString(value) {
  // An array is used as is; text with line breaks is one ingredient per line (commas allowed
  // inside an ingredient, e.g. "1 cup flour, sifted"); otherwise commas separate ingredients.
  const text = String(value || "");
  const parts = Array.isArray(value) ? value : text.includes("\n") ? text.split(/\r?\n/) : text.split(",");
  const items = parts
    .map((i) => String(i).trim())
    .filter(Boolean);
  const quote = (s) => (s.includes("'") && !s.includes('"') ? `"${s}"` : `'${s.replace(/'/g, "\\'")}'`);
  return `[${items.map(quote).join(", ")}]`;
}

// Validate and normalise the form body. Returns { error } or { data }.
function readBody(body, { creating }) {
  const data = {};
  if (creating || "recipe_name" in body) {
    const name = String(body.recipe_name ?? "").trim();
    if (!name) return { error: "Recipe name is required" };
    data.recipe_name = name;
  }
  if (creating || "cooking_directions" in body) {
    const dir = String(body.cooking_directions ?? "").trim();
    if (!dir) return { error: "Cooking directions are required" };
    data.cooking_directions = dir;
  }
  if (creating || "ingredients" in body) {
    const ing = toIngredientString(body.ingredients);
    if (ing === "[]") return { error: "Add at least one ingredient" };
    data.ingredients_list = ing;
  }
  if ("image_url" in body) {
    const url = String(body.image_url || "").trim();
    if (url && !/^https?:\/\//i.test(url)) return { error: "Image URL must start with http:// or https://" };
    data.image_url = url;
  }
  for (const n of NUTRIENTS) {
    if (!(n in body) || body[n] === "" || body[n] === null) continue;
    const v = Number(body[n]);
    if (!Number.isFinite(v) || v < 0) return { error: `${n} must be a number, 0 or more` };
    data[n] = v;
  }
  return { data };
}

// List with search and paging: GET /admin/recipes?search=&page=1&limit=20
router.get("/", async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const search = String(req.query.search || "").trim();
    const filter = {};
    if (search) {
      const or = [{ recipe_name: { $regex: escapeRegex(search), $options: "i" } }];
      if (/^\d+$/.test(search)) or.push({ recipe_id: Number(search) });
      filter.$or = or;
    }
    const [recipes, total] = await Promise.all([
      Recipe.find(filter).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Recipe.countDocuments(filter),
    ]);
    res.json({ recipes, total, page, pages: Math.max(Math.ceil(total / limit), 1) });
  } catch (err) {
    console.error("Error fetching recipes:", err);
    res.status(500).json({ detail: "Failed to fetch recipes" });
  }
});

// Create. The id is assigned here (highest numeric id + 1) so admins cannot clash with existing recipes.
router.post("/create", async (req, res) => {
  const { data, error } = readBody(req.body, { creating: true });
  if (error) return res.status(400).json({ detail: error });
  try {
    const last = await Recipe.findOne({ recipe_id: { $type: "number" } }).sort({ recipe_id: -1 }).select("recipe_id");
    data.recipe_id = (last?.recipe_id || 0) + 1;
    const recipe = await Recipe.create(data);
    res.status(201).json(recipe);
  } catch (err) {
    console.error("Error adding recipe:", err);
    const clash = err.code === 11000;
    res.status(clash ? 409 : 500).json({
      detail: clash ? "Another recipe was added at the same moment. Please try again." : "Failed to add recipe",
    });
  }
});

// Update by numeric recipe_id
router.put("/:recipe_id", async (req, res) => {
  const recipeId = Number(req.params.recipe_id);
  if (!Number.isInteger(recipeId)) return res.status(400).json({ detail: "Invalid recipe id" });
  const { data, error } = readBody(req.body, { creating: false });
  if (error) return res.status(400).json({ detail: error });
  try {
    const recipe = await Recipe.findOneAndUpdate({ recipe_id: recipeId }, data, { new: true, runValidators: true });
    if (!recipe) return res.status(404).json({ detail: "Recipe not found" });
    res.json(recipe);
  } catch (err) {
    console.error("Error updating recipe:", err);
    res.status(500).json({ detail: "Failed to update recipe" });
  }
});

// Delete by _id, and drop it from every user's bookmarks
router.delete("/delete/:id", async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ detail: "Invalid _id format" });
  try {
    const deleted = await Recipe.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ detail: "Recipe not found" });
    await User.updateMany({}, { $pull: { favorites: String(deleted.recipe_id) } });
    res.json({ message: "Recipe deleted successfully" });
  } catch (err) {
    console.error("Error deleting recipe:", err);
    res.status(500).json({ detail: "Failed to delete recipe" });
  }
});

module.exports = router;
