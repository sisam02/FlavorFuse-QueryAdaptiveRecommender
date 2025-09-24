const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const mongoose = require("mongoose");
const path = require("path"); 
const authRoutes = require("./route/authroute");
const adminRoutes = require("./route/adminroute");
const recipeRoutes=require("./route/recipe")
const app = express();

//  CORS config
app.use(cors({
  origin: "http://localhost:5173",   
  credentials: true,                 
}));

app.use(bodyParser.json());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  "/images",
  express.static(path.join(__dirname, "../backend/images/core-data-images"))
);
//  MongoDB connection
mongoose.connect("mongodb://localhost:27017/FlavorFuse", {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
.then(() => console.log(" MongoDB connected"))
.catch(err => console.error(" MongoDB connection error:", err));

//  Routes
app.use("/auth", authRoutes);
app.use("/admin", adminRoutes);
app.use("/admin/recipes",recipeRoutes)

//  Start server
const PORT = 5000;
app.listen(PORT, () => {
  console.log(` Server running on http://localhost:${PORT}`);
});
