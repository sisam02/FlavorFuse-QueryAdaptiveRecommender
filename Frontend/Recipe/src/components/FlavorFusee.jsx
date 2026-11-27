"use client"

import { useState, useEffect } from "react"
import axios from "axios"
import { useNavigate } from "react-router-dom"

// Components
import Header from "./Header"
import Hero from "./Hero"
import SimpleSearchBar from "./SimpleSearchBar"
import SmartSearch, { SearchSummary } from "./SmartSearch"
import RecipeGrid from "./RecipeGrid"
import RecipeModal from "./RecipeModal"
import LoginModal from "./LoginModal"
import SignupModal from "./SignupModal"
import ProfileModal from "./ProfileModal"
import AdminLogin from "./AdminLogin"


const API = axios.create({
  baseURL: "http://localhost:8000",
  headers: {
    "Content-Type": "application/json",
  },
})

const FlavorFusee = () => {
  const [recipesData, setRecipesData] = useState([]) // featured recipes
  const [recipes, setRecipes] = useState([]) // simple search

  const [activeSection, setActiveSection] = useState("home")
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const navigate = useNavigate()

  const [recommendedRecipes, setRecommendedRecipes] = useState([])
  const [recommendationMeta, setRecommendationMeta] = useState(null)
  const [searchQuery, setSearchQuery] = useState("")

  const [viewProfile, setViewProfile] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [bookmarkedRecipes, setBookmarkedRecipes] = useState([])
  const [selectedRecipe, setSelectedRecipe] = useState(null)

  // Modal control
  const [showLoginModal, setShowLoginModal] = useState(false)
  const [showSignupModal, setShowSignupModal] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)

  const [loginForm, setLoginForm] = useState({ email: "", password: "" })
  const [signupForm, setSignupForm] = useState({ name: "", email: "", password: "" })
  const [showAdminLogin, setShowAdminLogin] = useState(false);


  //Fetch featured recipes
  useEffect(() => {
    const fetchRecipes = async () => {
      try {
        const res = await axios.get("http://localhost:8000/recipes", { params: { limit: 12 } })
        const dataWithImages = res.data.map((r) => ({
          ...r,
          image_url: `http://localhost:8000/images/${r.recipe_id}.jpg`,
        }))
        setRecipesData(dataWithImages)

        console.log("fetched data length:", dataWithImages.length) // works immediately

        setRecipes(dataWithImages.slice(0, 12))
      } catch (err) {
        console.error("Error fetching recipes", err)
      }
    }

    fetchRecipes()

    const savedUser = JSON.parse(localStorage.getItem("currentUser") || "null")
    const token = localStorage.getItem("token")

    if (token) {
      const fetchUserData = async () => {
        try {
          const userResponse = await API.get("/auth/me", {
            headers: { Authorization: `Bearer ${token}` },
          })

          setCurrentUser(userResponse.data)
          localStorage.setItem("currentUser", JSON.stringify(userResponse.data))

          if (userResponse.data.favorites && Array.isArray(userResponse.data.favorites)) {
            console.log("[v0] Loading server favorites:", userResponse.data.favorites)
            setBookmarkedRecipes(userResponse.data.favorites)
            localStorage.setItem(`bookmarks_${userResponse.data.email}`, JSON.stringify(userResponse.data.favorites))
          } else {
            setBookmarkedRecipes([])
            localStorage.setItem(`bookmarks_${userResponse.data.email}`, JSON.stringify([]))
          }
        } catch (err) {
          console.error("Token invalid or expired:", err)
          localStorage.removeItem("token")
          localStorage.removeItem("currentUser")
          setCurrentUser(null)
          setBookmarkedRecipes([])
        }
      }

      fetchUserData()
    } else if (savedUser) {
      localStorage.removeItem("currentUser")
      setCurrentUser(null)
      setBookmarkedRecipes([])
    }
  }, [])

  //Bookmark toggle
  const toggleBookmark = (recipe_id) => {
    if (!currentUser) {
      setShowLoginModal(true)
      return
    }
    let updated
    if (bookmarkedRecipes.includes(recipe_id)) {
      updated = bookmarkedRecipes.filter((id) => id !== recipe_id)
    } else {
      updated = [...bookmarkedRecipes, recipe_id]
    }
    setBookmarkedRecipes(updated)
    localStorage.setItem(`bookmarks_${currentUser.email}`, JSON.stringify(updated))
  }

 


const handleBookmark = async (recipe) => {
  const token = localStorage.getItem("token");
  if (!token) {
    alert("Please login to bookmark recipes");
    return;
  }

  const getRecipeId = (recipe) => {
    return recipe?._id || recipe?.recipe_id || recipe?.id;
  };

  const recipeId = getRecipeId(recipe);
  if (!recipeId) {
    alert("Recipe ID not found");
    return;
  }

  // ✅ Convert to string here, before any usage
  const recipeIdStr = recipeId.toString();

  try {
    if (isBookmarked) {
      // Remove bookmark
      const response = await API.delete("/auth/bookmark", {
        data: { recipeId: recipeIdStr },
        headers: { Authorization: `Bearer ${token}` },
      });

      setIsBookmarked(false);
      setCurrentUser((prev) => ({
        ...prev,
        favorites: response.data.favorites,
      }));
      setBookmarkedRecipes(response.data.favorites);

      if (onBookmarkUpdate) {
        onBookmarkUpdate(recipeIdStr, false);
      }

      alert("Recipe removed from bookmarks!");
    } else {
      // Add bookmark
      const response = await API.post(
        "/auth/bookmark",
        { recipeId: recipeIdStr },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setIsBookmarked(true);
      setCurrentUser((prev) => ({
        ...prev,
        favorites: response.data.favorites,
      }));
      setBookmarkedRecipes(response.data.favorites);

      if (onBookmarkUpdate) {
        onBookmarkUpdate(recipeIdStr, true);
      }

      if (currentUser?.email) {
        localStorage.setItem(
          `bookmarks_${currentUser.email}`,
          JSON.stringify(response.data.favorites)
        );
      }

      alert("Recipe bookmarked!");
    }
  } catch (err) {
    console.error(err);
    alert(err.response?.data?.detail || "Failed to update bookmark");
  }
};


  // Simple search
  const searchRecipes = async () => {
    if (!searchQuery.trim()) {
      setRecipes(recipesData.slice(0, 12))
      return
    }
    try {
      const res = await axios.get("http://localhost:8000/recipes", {
        params: { search: searchQuery, limit: 12 },
      })
      const filtered = res.data.map((r) => ({
        ...r,
        image_url: `http://localhost:8000/images/${r.recipe_id}.jpg`,
      }))
      setRecipes(filtered.slice(0, 12))
    } catch (err) {
      console.error(err)
    }
  }

  const handleLogin = async (loginForm) => {
    const response = await API.post("/auth/login", {
      username: loginForm.email,
      password: loginForm.password,
    })

    localStorage.setItem("token", response.data.access_token)

    const userResponse = await API.get("/auth/me", {
      headers: { Authorization: `Bearer ${response.data.access_token}` },
    })

    setCurrentUser(userResponse.data)
    localStorage.setItem("currentUser", JSON.stringify(userResponse.data))

    if (userResponse.data.favorites && Array.isArray(userResponse.data.favorites)) {
      console.log("[v0] Syncing server favorites with local state:", userResponse.data.favorites)
      setBookmarkedRecipes(userResponse.data.favorites)
      localStorage.setItem(`bookmarks_${userResponse.data.email}`, JSON.stringify(userResponse.data.favorites))
    } else {
      setBookmarkedRecipes([])
      localStorage.setItem(`bookmarks_${userResponse.data.email}`, JSON.stringify([]))
    }
  }

  const handleSignup = () => {
    if (!signupForm.name || !signupForm.email || !signupForm.password) return
    const user = { name: signupForm.name, email: signupForm.email }
    setCurrentUser(user)
    localStorage.setItem("currentUser", JSON.stringify(user))
    setShowSignupModal(false)
    setSignupForm({ name: "", email: "", password: "" })
  }

  const handleLogout = () => {
    setCurrentUser(null)
    setBookmarkedRecipes([])
    localStorage.removeItem("currentUser")
    localStorage.removeItem("token")
  }

  const handleUpdateProfile = (updatedProfile) => {
    const updatedUser = { ...currentUser, ...updatedProfile }
    setCurrentUser(updatedUser)
    localStorage.setItem("currentUser", JSON.stringify(updatedUser))
  }

  const handleRemoveBookmark = async (recipeId) => {
    const token = localStorage.getItem("token")
    if (!token) {
      // If no token, just update local state
      toggleBookmark(recipeId)
      return
    }

    try {
      const response =  await API.delete(`/auth/bookmark/${recipeId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      
      console.log("[v0] Server response after removal:", response.data.favorites)

      setCurrentUser((prev) => ({ ...prev, favorites: response.data.favorites }))
      setBookmarkedRecipes(response.data.favorites)

      if (currentUser?.email) {
        localStorage.setItem(`bookmarks_${currentUser.email}`, JSON.stringify(response.data.favorites))
      }

      console.log("[v0] Recipe removed from bookmarks successfully")
    } catch (err) {
      console.error("Error removing bookmark:", err)
      // Fallback to local state update if API fails
      toggleBookmark(recipeId)
      alert("Failed to remove bookmark from server, but updated locally.")
    }
  }

  const handleBookmarkUpdate = (recipeId, isBookmarked) => {
    let updated
    if (isBookmarked) {
      updated = [...bookmarkedRecipes, recipeId]
    } else {
      updated = bookmarkedRecipes.filter((id) => id !== recipeId)
    }
    setBookmarkedRecipes(updated)
    if (currentUser?.email) {
      localStorage.setItem(`bookmarks_${currentUser.email}`, JSON.stringify(updated))
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-teal-50">
      {console.log("[v0] showProfileModal state:", showProfileModal)}

      <div className="fixed top-4 right-4 z-50">
        <button
          onClick={() => navigate("/admin")}
          className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-200 shadow-lg"
          title="Admin Access"
        >
          Admin
        </button>
      </div>

      <Header
        currentUser={currentUser}
        handleLogout={handleLogout}
        setShowLoginModal={setShowLoginModal}
        setShowSignupModal={setShowSignupModal}
        setActiveSection={setActiveSection}
        activeSection={activeSection}
        navigate={navigate}
        showProfileModal={showProfileModal}
        setShowProfileModal={setShowProfileModal}
        isMenuOpen={isMenuOpen}
        setIsMenuOpen={setIsMenuOpen}
      />

      {/* Home */}
      <section id="home">
        <Hero />
        <SimpleSearchBar searchQuery={searchQuery} setSearchQuery={setSearchQuery} onSearch={searchRecipes} />
      </section>

      {/* Recipes */}
      <section id="recipes" className="py-30 px-4">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-4xl font-bold text-center text-gray-800 mb-12">
            {searchQuery ? "Search Results" : "Featured Recipes"}
          </h2>

          <RecipeGrid
            recipesData={recipes}
            bookmarkedRecipes={bookmarkedRecipes}
            toggleBookmark={toggleBookmark}
            onRecipeClick={setSelectedRecipe}
            autoScroll={Boolean(searchQuery)}
          />
        </div>
      </section>

      {/* Recommendation: ingredients + nutrition limits together (POST /recommend/hybrid) */}
      <section id="recommendation" className="py-16 px-4 bg-gradient-to-b from-orange-50/60 to-teal-50/60">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-4xl font-bold text-center text-gray-800 mb-3">Recommendation</h2>
          <p className="text-center text-gray-600 mb-10 max-w-2xl mx-auto">
            Tell us what you have and any nutrition goals. When no recipe meets every limit, you get the
            closest healthy matches instead of nothing.
          </p>

          <SmartSearch
            onResults={(results, meta) => {
              setRecommendedRecipes(results)
              setRecommendationMeta(meta)
            }}
          />

          {recommendationMeta && (
            <>
              <SearchSummary meta={recommendationMeta} />
              <RecipeGrid
                recipesData={recommendedRecipes}
                bookmarkedRecipes={bookmarkedRecipes}
                toggleBookmark={toggleBookmark}
                onRecipeClick={setSelectedRecipe}
              />
            </>
          )}
        </div>
      </section>

      {/* Recipe Modal */}
      {selectedRecipe && (
        <RecipeModal
          recipe={selectedRecipe}
          onClose={() => setSelectedRecipe(null)}
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
          bookmarkedRecipes={bookmarkedRecipes}
          onBookmarkUpdate={handleBookmarkUpdate}
        />
      )}

      {/* About Section */}
      <section id="about" className="py-16 px-4">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-bold mb-4 text-center">About FlavorFuse</h2>
          <p className="text-gray-600 text-center">
            FlavorFuse is your personal recipe recommender powered by ingredients and nutrition preferences.
          </p>
        </div>
      </section>

      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => {
          console.log("[v0] ProfileModal closing")
          setShowProfileModal(false)
        }}
        currentUser={currentUser}
        bookmarkedRecipes={bookmarkedRecipes}
        recipesData={recipesData}
        onRecipeClick={setSelectedRecipe}
        onRemoveBookmark={handleRemoveBookmark}
        onUpdateProfile={handleUpdateProfile}
      />

      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        switchToSignup={() => {
          setShowLoginModal(false)
          setShowSignupModal(true)
        }}
        setCurrentUser={setCurrentUser}
      />

      <SignupModal
        isOpen={showSignupModal}
        onClose={() => setShowSignupModal(false)}
        signupForm={signupForm}
        setSignupForm={setSignupForm}
        handleSignup={handleSignup}
        switchToLogin={() => {
          setShowSignupModal(false)
          setShowLoginModal(true)
        }}
      />

      
    </div>
  )
}

export default FlavorFusee
