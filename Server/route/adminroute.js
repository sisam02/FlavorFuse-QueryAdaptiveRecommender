const express = require("express");
const jwt = require("jsonwebtoken");
const User = require("../model/User");
const Recipe = require("../model/Recipe");

const router = express.Router();

const SECRET_KEY = "yoursecret";
const ADMIN_EMAIL = "admin@flavorfuse.com";
const ADMIN_PASSWORD = "admin123";

// Middleware to check admin
async function authenticateAdmin(req, res, next) {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader) return res.status(401).json({ detail: "No token provided" });

    const token = authHeader.split(" ")[1];
    if (!token) return res.status(401).json({ detail: "Token missing" });

    const decoded = jwt.verify(token, SECRET_KEY);
    if (decoded.sub !== ADMIN_EMAIL) {
      return res.status(403).json({ detail: "Admin access required" });
    }

    req.admin = decoded;
    next();
  } catch (err) {
    res.status(401).json({ detail: "Invalid admin token" });
  }
}

// Admin login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (email !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
      return res.status(401).json({ detail: "Invalid admin credentials" });
    }

    const token = jwt.sign({ sub: email, role: "admin" }, SECRET_KEY, { expiresIn: "24h" });
    res.json({ access_token: token, token_type: "bearer" });
  } catch (err) {
    res.status(500).json({ detail: "Server error", error: err.message });
  }
});

// Example: fetch all users
router.get("/users", authenticateAdmin, async (req, res) => {
  try {
    const users = await User.find({}).select("-password_hash");
    res.json(users);
  } catch (err) {
    res.status(500).json({ detail: "Failed to fetch users", error: err.message });
  }
});

module.exports = router;
