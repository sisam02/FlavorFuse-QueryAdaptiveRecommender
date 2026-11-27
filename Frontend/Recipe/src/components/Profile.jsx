

"use client"

import { useState, useEffect } from "react"
import { User, Mail, Camera, Heart, X, Eye, Edit2, Save } from "lucide-react"
import API from "../api"
import axios from "axios"

const Profile = ({
  currentUser,
  bookmarkedRecipes = [],
  recipesData = [],
  onRecipeClick,
  onRemoveBookmark,
  onUpdateProfile,
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const [editedProfile, setEditedProfile] = useState({ name: "", email: "" })
  const [bookmarkedData, setBookmarkedData] = useState([])
  const [loading, setLoading] = useState(true)

  // Sync editedProfile with currentUser
  useEffect(() => {
    if (currentUser) {
      setEditedProfile({
        name: currentUser.username || currentUser.name || "",
        email: currentUser.email || "",
      })
    }
  }, [currentUser])

  useEffect(() => {
    const fetchBookmarkedRecipes = async () => {
      if (!currentUser) {
        setLoading(false)
        return
      }

      const token = localStorage.getItem("token")
      if (!token) {
        setLoading(false)
        return
      }

      try {
        // Get user's favorites from database
        const userResponse = await API.get("/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
        })

        const userFavorites = userResponse.data.favorites || []
        console.log("[v0] Fetched user favorites from DB:", userFavorites)

      

        // Fetch only the bookmarked recipes from the recipe backend
        let bookmarked = []
        if (userFavorites.length > 0) {
          const recipesRes = await axios.get("http://localhost:8000/recipes/by-ids", {
            params: { ids: userFavorites.join(",") },
          })
          bookmarked = recipesRes.data
        }

        console.log("[v1] Fetched bookmarked recipes:", bookmarked);
        setBookmarkedData(bookmarked);



      } catch (error) {
        console.error("Error fetching bookmarked recipes:", error)
        // Fallback to props if API fails
        const fallbackBookmarked = recipesData.filter((r) => {
          const isBookmarked = bookmarkedRecipes.includes(r.recipe_id)
          return isBookmarked
        })
        setBookmarkedData(fallbackBookmarked)
      } finally {
        setLoading(false)
      }
    }

    fetchBookmarkedRecipes()
  }, [currentUser, recipesData, bookmarkedRecipes])






  const handleEditProfile = () => setIsEditing(true)

  const handleSaveProfile = () => {
    if (onUpdateProfile) onUpdateProfile(editedProfile)
    setIsEditing(false)
  }

  const handleCancelEdit = () => {
    setEditedProfile({
      name: currentUser.username || currentUser.name || "",
      email: currentUser.email || "",
    })
    setIsEditing(false)
  }

  const handleViewRecipe = (recipe) => {
    if (onRecipeClick) onRecipeClick(recipe)
  }

  const handleRemove = async (recipeId) => {
    const token = localStorage.getItem("token")

    if (!token) {
      // Fallback to prop function if no token
      if (onRemoveBookmark) onRemoveBookmark(recipeId)
      return
    }

    try {
      const response = await API.delete(`/auth/bookmark/${recipeId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      console.log("[v0] Bookmark removed from server:", response.data)

      // Update local state immediately
      setBookmarkedData((prev) =>
        prev.filter((recipe) => {
          const id = recipe.recipe_id || recipe._id || recipe.id
          return id !== recipeId
        }),
      )

      // Also call the parent callback to update other components
      if (onRemoveBookmark) onRemoveBookmark(recipeId)

      alert("Recipe removed from bookmarks!")
    } catch (error) {
      console.error("Error removing bookmark:", error)
      alert("Failed to remove bookmark. Please try again.")
    }
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 to-red-50">
        <div className="bg-white rounded-2xl shadow-xl p-10 text-center max-w-md mx-4">
          <div className="w-20 h-20 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <User className="w-10 h-10 text-orange-500" />
          </div>
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Please Log In</h2>
          <p className="text-gray-600 mb-6">You need to log in to view your profile and manage bookmarked recipes.</p>
          <button className="bg-orange-500 hover:bg-orange-600 text-white px-8 py-3 rounded-full font-semibold transition-colors">
            Sign In
          </button>
        </div>
      </div>
    )
  }

  return (
    <section className="min-h-screen bg-gradient-to-br from-orange-50 to-red-50 py-10">
      <div className="max-w-7xl mx-auto px-4">
        {/* --- User Info --- */}
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-8 flex flex-col md:flex-row items-start md:items-center gap-8">
          <div className="relative">
            <div className="w-32 h-32 bg-gradient-to-br from-orange-400 to-red-500 rounded-full flex items-center justify-center text-white text-4xl font-bold shadow-lg overflow-hidden">
              {currentUser.profilePicture ? (
                <img
                  src={currentUser.profilePicture || "/placeholder.svg"}
                  alt="Profile"
                  className="w-32 h-32 rounded-full object-cover"
                />
              ) : (
                (currentUser.username || currentUser.name)?.charAt(0).toUpperCase() || "U"
              )}
            </div>
            {/* <button className="absolute -bottom-2 -right-2 bg-orange-500 hover:bg-orange-600 text-white p-3 rounded-full shadow-lg transition-colors">
              <Camera className="w-4 h-4" />
            </button> */}
          </div>

          <div className="flex-1">
            {isEditing ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Name</label>
                  <input
                    type="text"
                    value={editedProfile.name}
                    onChange={(e) => setEditedProfile({ ...editedProfile, name: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                  <input
                    type="email"
                    value={editedProfile.email}
                    onChange={(e) => setEditedProfile({ ...editedProfile, email: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  />
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={handleSaveProfile}
                    className="bg-green-500 hover:bg-green-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors"
                  >
                    <Save className="w-4 h-4" /> Save
                  </button>
                  <button
                    onClick={handleCancelEdit}
                    className="bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors"
                  >
                    <X className="w-4 h-4" /> Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <h1 className="text-3xl font-bold text-gray-800">{currentUser.username || currentUser.name}</h1>
                  <button
                    onClick={handleEditProfile}
                    className="text-orange-500 hover:text-orange-600 p-2 hover:bg-orange-50 rounded-lg transition-colors"
                  >
                    <Edit2 className="w-5 h-5" />
                  </button>
                </div>
                <div className="flex items-center gap-2 text-gray-600 mb-4">
                  <Mail className="w-5 h-5" /> <span>{currentUser.email}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* --- Bookmarked Recipes --- */}
        <div className="bg-white rounded-2xl shadow-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <Heart className="w-6 h-6 text-red-500 fill-current" />
            <h2 className="text-2xl font-bold text-gray-800">Bookmarked Recipes</h2>
            <span className="bg-orange-100 text-orange-800 px-3 py-1 rounded-full text-sm font-medium">
              {bookmarkedData.length}
            </span>
          </div>

          {loading ? (
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500"></div>
            </div>
          ) : bookmarkedData.length === 0 ? (
            <div className="text-center py-12">
              <Heart className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500 text-lg">You haven't bookmarked any recipes yet.</p>
              <p className="text-gray-400 text-sm mt-2">Start exploring recipes and save your favorites!</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {bookmarkedData.map((recipe) => (
                <div
                  key={recipe.recipe_id || recipe._id || recipe.id}
                  className="bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow p-4 flex flex-col gap-2"
                >
                  <div className="cursor-pointer" onClick={() => handleViewRecipe(recipe)}>
                    <img
                      src={recipe.image_url || "/placeholder.svg"}
                      alt={recipe.recipe_name}
                      className="w-full h-48 object-cover rounded-lg hover:opacity-90 transition-opacity"
                    />


                    <h4 className="mt-3 font-semibold text-gray-800 line-clamp-2">{recipe.recipe_name}</h4>
                    {recipe.description && (
                      <p className="text-gray-600 text-sm mt-1 line-clamp-2">{recipe.description}</p>
                    )}
                  </div>
                  <div className="flex gap-2 mt-4">
                    {/* <button
                      onClick={() => handleViewRecipe(recipe)}
                      className="flex-1 bg-orange-400 hover:bg-orange-400 text-white py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors"
                    >
                      <Eye className="w-4 h-4" /> View
                    </button> */}
                    <button
                      onClick={() => handleRemove(recipe.recipe_id || recipe._id || recipe.id)}
                      className="flex-1 bg-red-500 hover:bg-red-600 text-white py-2 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors"
                    >
                      <X className="w-4 h-4" /> Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export default Profile




