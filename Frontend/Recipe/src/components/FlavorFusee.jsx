"use client"

import { useState, useEffect } from "react"
import axios from "axios"
import { useNavigate } from "react-router-dom"
import API from "../api" // account server (port 5000): login, profile, bookmarks

// Components
import Header from "./Header"
import Hero from "./Hero"
import SmartSearch, { SearchSummary } from "./SmartSearch"
import RecipeGrid from "./RecipeGrid"
import RecipeModal from "./RecipeModal"
import LoginModal from "./LoginModal"
import SignupModal from "./SignupModal"
import ProfileModal from "./ProfileModal"
import AdminLogin from "./AdminLogin"



const PAGE_SIZE = 12

const FlavorFusee = () => {
  const [recipesData, setRecipesData] = useState([]) // featured recipes
  const [recipes, setRecipes] = useState([]) // browse list
  const [hasMore, setHasMore] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [visible, setVisible] = useState(PAGE_SIZE) // how many loaded recipes are shown

  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const navigate = useNavigate()

  const [recommendedRecipes, setRecommendedRecipes] = useState([])
  const [recommendationMeta, setRecommendationMeta] = useState(null)
  const [loadingRecipes, setLoadingRecipes] = useState(true)
  const [recipesError, setRecipesError] = useState("")

  const [currentUser, setCurrentUser] = useState(null)
  const [bookmarkedRecipes, setBookmarkedRecipes] = useState([])
  const [selectedRecipe, setSelectedRecipe] = useState(null)

  // Modal control
  const [showLoginModal, setShowLoginModal] = useState(false)
  const [showSignupModal, setShowSignupModal] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)



  //Fetch featured recipes
  useEffect(() => {
    const fetchRecipes = async () => {
      try {
        const res = await axios.get("http://localhost:8000/recipes", { params: { limit: PAGE_SIZE } })
        const dataWithImages = res.data.map((r) => ({
          ...r,
          image_url: `http://localhost:8000/images/${r.recipe_id}.jpg`,
        }))
        setRecipesData(dataWithImages)

        setRecipes(dataWithImages)
        setHasMore(dataWithImages.length === PAGE_SIZE)
      } catch (err) {
        console.error("Error fetching recipes", err)
        setRecipesError("Could not load recipes. Is the backend running on port 8000?")
      } finally {
        setLoadingRecipes(false)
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

  // Bookmark toggle: saved on the server when logged in (ids are stored as strings there)
  const toggleBookmark = async (recipe_id) => {
    if (!currentUser) {
      setShowLoginModal(true)
      return
    }
    const id = String(recipe_id)
    const previous = bookmarkedRecipes.map(String)
    const adding = !previous.includes(id)
    const optimistic = adding ? [...previous, id] : previous.filter((x) => x !== id)
    setBookmarkedRecipes(optimistic)

    const token = localStorage.getItem("token")
    let saved = optimistic
    if (token) {
      try {
        const headers = { Authorization: `Bearer ${token}` }
        const res = adding
          ? await API.post("/auth/bookmark", { recipeId: id }, { headers })
          : await API.delete(`/auth/bookmark/${id}`, { headers })
        saved = (res.data.favorites || optimistic).map(String)
        setBookmarkedRecipes(saved)
        setCurrentUser((prev) => ({ ...prev, favorites: saved }))
      } catch (err) {
        console.error("Failed to update bookmark on the server:", err)
        setBookmarkedRecipes(previous) // roll back so the heart matches what is saved
        const why = err.response
          ? `${err.response.status} ${err.response.data?.detail || err.response.data?.message || ""}`
          : "cannot reach the account server on port 5000 (is `node server.js` running?)"
        alert(`Could not update your bookmark: ${why}`)
        return
      }
    }
    localStorage.setItem(`bookmarks_${currentUser.email}`, JSON.stringify(saved))
  }

  // Browse: load the next page of recipes
  const loadMore = async () => {
    if (recipes.length > visible) {
      setVisible((v) => v + PAGE_SIZE) // already loaded earlier, e.g. after Show less
      return
    }
    setLoadingMore(true)
    try {
      const res = await axios.get("http://localhost:8000/recipes", {
        params: { limit: PAGE_SIZE, skip: recipes.length },
      })
      const next = res.data.map((r) => ({
        ...r,
        image_url: r.image_url || `http://localhost:8000/images/${r.recipe_id}.jpg`,
      }))
      setRecipes((prev) => [...prev, ...next])
      setVisible((v) => v + PAGE_SIZE)
      setHasMore(next.length === PAGE_SIZE)
    } catch (err) {
      console.error(err)
      setRecipesError("Could not load more recipes.")
    } finally {
      setLoadingMore(false)
    }
  }

  // Browse: fold the list back to the first page and return to the top of the section
  const showLess = () => {
    setVisible(PAGE_SIZE)
    document.getElementById("recipes")?.scrollIntoView({ behavior: "smooth", block: "start" })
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

  return (
    <div className="min-h-screen bg-canvas text-stone-900">
      <Header
        currentUser={currentUser}
        handleLogout={handleLogout}
        setShowLoginModal={setShowLoginModal}
        setShowSignupModal={setShowSignupModal}
        setShowProfileModal={setShowProfileModal}
        isMenuOpen={isMenuOpen}
        setIsMenuOpen={setIsMenuOpen}
      />

      {/* Find: ingredients + nutrition limits together (POST /recommend/hybrid) */}
      <Hero>
        <SmartSearch
          onResults={(results, meta) => {
            setRecommendedRecipes(results)
            setRecommendationMeta(meta)
          }}
        />
      </Hero>

      {recommendationMeta && (
        <section id="results" className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
          <h2 className="text-2xl font-bold text-stone-900 mb-4">Your recipes</h2>
          <SearchSummary meta={recommendationMeta} />
          <RecipeGrid
            recipesData={recommendedRecipes}
            bookmarkedRecipes={bookmarkedRecipes}
            toggleBookmark={toggleBookmark}
            onRecipeClick={setSelectedRecipe}
          />
        </section>
      )}

      {/* Browse: everything else, page by page (searching happens in the box at the top) */}
      <section id="recipes" className="bg-white border-t border-stone-200 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <h2 className="text-2xl font-bold text-stone-900">Browse recipes</h2>
            <p className="text-stone-600 mt-1">
              Not sure what to cook? Look around, or{" "}
              <a href="#home" className="text-orange-700 font-medium hover:underline">search above</a>.
            </p>
          </div>

          {recipesError && !recipes.length ? (
            <p className="text-center text-red-700 bg-red-50 rounded-xl px-4 py-3 max-w-xl mx-auto" role="alert">
              {recipesError}
            </p>
          ) : (
            <>
              <RecipeGrid
                recipesData={recipes.slice(0, visible)}
                loading={loadingRecipes}
                bookmarkedRecipes={bookmarkedRecipes}
                toggleBookmark={toggleBookmark}
                onRecipeClick={setSelectedRecipe}
                autoScroll={false}
              />
              {!loadingRecipes && (hasMore || recipes.length > visible || visible > PAGE_SIZE) && (
                <div className="flex flex-wrap justify-center gap-3 mt-10">
                  {(hasMore || recipes.length > visible) && (
                    <button
                      onClick={loadMore}
                      disabled={loadingMore}
                      className="px-8 py-3 rounded-full border border-stone-300 bg-white font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-60"
                    >
                      {loadingMore ? "Loading…" : "Show more recipes"}
                    </button>
                  )}
                  {visible > PAGE_SIZE && (
                    <button
                      onClick={showLess}
                      className="px-8 py-3 rounded-full text-stone-600 font-medium hover:bg-stone-100"
                    >
                      Show less
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Recipe Modal */}
      {selectedRecipe && (
        <RecipeModal
          recipe={selectedRecipe}
          onClose={() => setSelectedRecipe(null)}
          toggleBookmark={toggleBookmark}
          isBookmarked={bookmarkedRecipes.map(String).includes(String(selectedRecipe.recipe_id))}
        />
      )}

      <footer className="border-t border-stone-200 py-8 text-center text-sm text-stone-500">
        <p>
          FlavorFuse ranks recipes by your ingredients and nutrition goals together.
          <button onClick={() => navigate("/admin")} className="ml-3 underline hover:text-stone-800">Admin</button>
        </p>
      </footer>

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
        onLoggedIn={(user) => setBookmarkedRecipes((user.favorites || []).map(String))}
      />

      <SignupModal
        isOpen={showSignupModal}
        onClose={() => setShowSignupModal(false)}
        switchToLogin={() => {
          setShowSignupModal(false)
          setShowLoginModal(true)
        }}
      />

      
    </div>
  )
}

export default FlavorFusee
