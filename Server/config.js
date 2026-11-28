// Shared settings, read from environment variables or from Server/.env (never committed):
//   JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
// See .env.example. The fallbacks at the bottom are development defaults only.
const fs = require("fs");
const path = require("path");

// Minimal .env reader (KEY=value lines), so no extra dependency is needed.
const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
}

const SECRET_KEY = process.env.JWT_SECRET || "yoursecret";
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@flavorfuse.com").toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

if (!process.env.JWT_SECRET || !process.env.ADMIN_PASSWORD) {
  console.warn("WARNING: using default JWT_SECRET / ADMIN_PASSWORD. Copy .env.example to .env and set real values.");
}

module.exports = { SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD };
