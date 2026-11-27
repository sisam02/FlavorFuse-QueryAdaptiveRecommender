const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const User = require("../model/User");

const router = express.Router();

const { SECRET_KEY, ADMIN_EMAIL } = require("../config");
const ACCESS_TOKEN_EXPIRE_MINUTES = 60;

function createAccessToken(payload) {
  return jwt.sign(payload, SECRET_KEY, { expiresIn: `${ACCESS_TOKEN_EXPIRE_MINUTES}m` });
}

// Register
router.post("/register", async (req, res) => {
  try {
    const { password, username } = req.body;
    const email = String(req.body.email || "").trim().toLowerCase();

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ detail: "Please enter a valid email address" });
    }
    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ detail: "Password must be at least 6 characters" });
    }
    // The admin account is separate; nobody may register its address as an ordinary user.
    if (email === ADMIN_EMAIL) {
      return res.status(400).json({ detail: "Email already registered" });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ detail: "Email already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = new User({
      email,
      password_hash: hashedPassword,
      username: username || email.split("@")[0],
    });

    await newUser.save();
    res.json({ message: "User registered successfully" });
  } catch (err) {
    res.status(500).json({ detail: "Server error", error: err.message });
  }
});

// Login
router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ email: String(username || "").trim().toLowerCase() });

    if (!user) {
      return res.status(401).json({ detail: "Invalid credentials" });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ detail: "Invalid credentials" });
    }

    const token = createAccessToken({ sub: user.email });
    res.json({ access_token: token, token_type: "bearer" });
  } catch (err) {
    res.status(500).json({ detail: "Server error", error: err.message });
  }
});

// Middleware: get current user
async function getCurrentUser(req, res, next) {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader) return res.status(401).json({ detail: "No token provided" });

    const token = authHeader.split(" ")[1];
    if (!token) return res.status(401).json({ detail: "Token missing" });

    const decoded = jwt.verify(token, SECRET_KEY);
    const user = await User.findOne({ email: decoded.sub }).select("-password_hash");

    if (!user) return res.status(401).json({ detail: "User not found" });

    req.user = user;
    next();
  } catch (err) {
    res.status(401).json({ detail: "Invalid token" });
  }
}




router.get("/me", getCurrentUser, async (req, res) => {
  try {
    const user = req.user;
    res.json({
      _id: user._id.toString(),
      email: user.email,
      username: user.username,
      favorites: (user.favorites || [])
        .filter(f => f)                  // 🚀 skip nulls
        .map(f => f.toString()),
    });
  } catch (err) {
    console.error("Error in /me:", err);
    res.status(500).json({ detail: "Failed to fetch user", error: err.message });
  }
});

router.delete("/bookmark/:recipeId", getCurrentUser, async (req, res) => {
  try {
    const { recipeId } = req.params;
    const user = req.user;

    if (!user.favorites || !user.favorites.includes(recipeId)) {
      return res.status(404).json({ detail: "Recipe not in bookmarks" });
    }

    // Remove recipeId from user's favorites
    user.favorites = user.favorites.filter(fav => fav.toString() !== recipeId.toString());
    await user.save();

    res.json({ message: "Recipe removed from bookmarks successfully", favorites: user.favorites });
  } catch (err) {
    console.error("Error removing bookmark:", err);
    res.status(500).json({ detail: "Failed to remove bookmark", error: err.message });
  }
});




router.post("/bookmark", getCurrentUser, async (req, res) => {
  console.log("req:",req.body)
  const user = req.user;
  const { recipeId } = req.body;
  

  if (!recipeId || typeof recipeId !== "string") {
    return res.status(400).json({ message: "Valid recipe_id is required" });
  }

  // Prevent duplicates
  if (!user.favorites.includes(recipeId)) {
    user.favorites.push(recipeId);
    await user.save();
  }

  res.status(200).json({ message: "Bookmark saved!", favorites: user.favorites });
});




module.exports = router;
