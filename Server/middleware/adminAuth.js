const jwt = require("jsonwebtoken");
const { SECRET_KEY, ADMIN_EMAIL } = require("../config");

// Only tokens issued by POST /admin/login carry role "admin". Checking the email alone is not
// enough: anyone could register that email as an ordinary user and get a valid user token.
function authenticateAdmin(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader) return res.status(401).json({ detail: "No token provided" });
  const token = authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ detail: "Token missing" });

  let decoded;
  try {
    decoded = jwt.verify(token, SECRET_KEY);
  } catch {
    return res.status(401).json({ detail: "Invalid or expired admin token" });
  }
  if (decoded.role !== "admin" || decoded.sub !== ADMIN_EMAIL) {
    return res.status(403).json({ detail: "Admin access required" });
  }
  req.admin = decoded;
  next();
}

module.exports = authenticateAdmin;
