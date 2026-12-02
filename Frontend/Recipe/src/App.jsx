import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import FlavorFusee from './components/FlavorFusee';
import Profile from './components/Profile';
import AdminDashboard from "./components/AdminDashboard"
import RecipeModal from "./components/RecipeModal";

function App() {
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  const [currentUser, setCurrentUser] = useState(JSON.parse(localStorage.getItem('currentUser') || 'null'));
  const [bookmarkedRecipes, setBookmarkedRecipes] = useState(currentUser ? JSON.parse(localStorage.getItem(`bookmarks_${currentUser.email}`) || '[]') : []);
  const [recipesData, setRecipesData] = useState([]);
  

  return (
    <Router>
      <Routes>
        <Route 
          path="/" 
          element={
            <FlavorFusee
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              bookmarkedRecipes={bookmarkedRecipes}
              setBookmarkedRecipes={setBookmarkedRecipes}
              recipesData={recipesData}
              setRecipesData={setRecipesData}
              selectedRecipe={selectedRecipe}
              setSelectedRecipe={setSelectedRecipe}
            />
          } 
        />
        <Route 
          path="/profile" 
          element={
            <Profile
              currentUser={currentUser}
              bookmarkedRecipes={bookmarkedRecipes}
              recipesData={recipesData}
              onRecipeClick={setSelectedRecipe}
              onRemoveBookmark={(recipeId) =>
                setBookmarkedRecipes((prev) => prev.filter((id) => id !== recipeId)) }
            />
          } 
        />
        
        <Route path="/admin" element={<AdminDashboard />} />

      </Routes>

        
      {selectedRecipe && (
        <RecipeModal
          recipe={selectedRecipe}
          onClose={() => setSelectedRecipe(null)}
          isBookmarked={bookmarkedRecipes.map(String).includes(String(selectedRecipe.recipe_id))}
        />
      )}
    </Router>
  );
}

export default App;



