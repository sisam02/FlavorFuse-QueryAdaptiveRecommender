const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../model/User");
const Recipe = require("../model/Recipe");
const authenticateAdmin = require("../middleware/adminAuth");
const { SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD } = require("../config");

const router = express.Router();

// Admin login
router.post("/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (email !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ detail: "Invalid admin credentials" });
  }
  const token = jwt.sign({ sub: email, role: "admin" }, SECRET_KEY, { expiresIn: "24h" });
  res.json({ access_token: token, token_type: "bearer" });
});

// All users (without password hashes)
router.get("/users", authenticateAdmin, async (req, res) => {
  try {
    const users = await User.find({}).select("-password_hash").sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    res.status(500).json({ detail: "Failed to fetch users", error: err.message });
  }
});

// A user's bookmarked recipes
router.get("/users/:id/bookmarks", authenticateAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ detail: "Invalid user id" });
    }
    const user = await User.findById(req.params.id).select("-password_hash");
    if (!user) return res.status(404).json({ detail: "User not found" });
    const ids = (user.favorites || []).map(Number).filter(Number.isInteger);
    const bookmarks = ids.length ? await Recipe.find({ recipe_id: { $in: ids } }) : [];
    res.json({ user, bookmarks });
  } catch (err) {
    res.status(500).json({ detail: "Failed to fetch bookmarks", error: err.message });
  }
});

// Delete a user
router.delete("/users/:id", authenticateAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ detail: "Invalid user id" });
    }
    const deleted = await User.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ detail: "User not found" });
    res.json({ message: "User deleted" });
  } catch (err) {
    res.status(500).json({ detail: "Failed to delete user", error: err.message });
  }
});

module.exports = router;
