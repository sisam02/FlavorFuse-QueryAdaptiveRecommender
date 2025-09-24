"use client"

import { useState, useEffect } from "react"
import axios from "axios"

const RecipeManagement = () => {
  const [recipes, setRecipes] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingRecipe, setEditingRecipe] = useState(null)
  const [error, setError] = useState(null)
  const [formData, setFormData] = useState({
    recipe_id: "",
    recipe_name: "",
    image_url: "",
    ingredients: "",
    cooking_directions: "",
    calories: "",
    fat: "",
    carbohydrates: "",
    sodium: "",
    protein: "",
    cholesterol: "",
    fiber: "",
  })

  useEffect(() => {
    fetchRecipes()
  }, [])

  const fetchRecipes = async () => {
    try {
      const token = localStorage.getItem("adminToken")
      const response = await axios.get("http://localhost:5000/admin/recipes", {
        headers: { Authorization: `Bearer ${token}` },
      })
      console.log(response.data)
      setRecipes(response.data)
      setError(null)
    } catch (err) {
      console.error("Error fetching recipes:", err)
      setError("Failed to connect to server. Please ensure your backend is running on port 5000.")
    } finally {
      setLoading(false)
    }
  }

  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    try {
      const token = localStorage.getItem("adminToken")

      if (editingRecipe) {
        // Update existing recipe
        await axios.put(`http://localhost:5000/admin/recipes/${editingRecipe.recipe_id}`, formData, {
          headers: { Authorization: `Bearer ${token}` },
        })
        alert("Recipe updated successfully")
      } else {
        // Add new recipe
        await axios.post("http://localhost:5000/admin/recipes/create", formData, {
          headers: { Authorization: `Bearer ${token}` },
        })
        alert("Recipe added successfully")
      }

      resetForm()
      fetchRecipes()
    } catch (err) {
      console.error("Error saving recipe:", err)
      alert(err.response?.data?.detail || "Failed to save recipe")
    }
  }

  const deleteRecipe = async (recipeId) => {
    if (!window.confirm("Are you sure you want to delete this recipe?")) return
console.log(recipeId)
    try {
      const token = localStorage.getItem("adminToken")
 await axios.delete(`http://localhost:5000/admin/recipes/delete/${recipeId}`)
      setRecipes(recipes.filter((recipe) => recipe.recipe_id !== recipeId))
      alert("Recipe deleted successfully")
    } catch (err) {
      console.error("Error deleting recipe:", err)
      alert("Failed to delete recipe")
    }
  }

  const editRecipe = (recipe) => {
    setEditingRecipe(recipe)
    setFormData({
      recipe_id: recipe.recipe_id,
      recipe_name: recipe.recipe_name,
      image_url: recipe.image_url || "",
      ingredients: Array.isArray(recipe.ingredients_list) ? recipe.ingredients_list.join(", ") : recipe.ingredients_list,
      cooking_directions: recipe.cooking_directions,
      calories: recipe.calories?.toString() || "",
      fat: recipe.fat?.toString() || "",
      carbohydrates: recipe.carbohydrates?.toString() || "",
      sodium: recipe.sodium?.toString() || "",
      protein: recipe.protein?.toString() || "",
      cholesterol: recipe.cholesterol?.toString() || "",
      fiber: recipe.fiber?.toString() || "",
    })
    setShowForm(true)
  }

  const resetForm = () => {
    setFormData({
      recipe_id: "",
      recipe_name: "",
      image_url: "",
      ingredients: "",
      cooking_directions: "",
      calories: "",
      fat: "",
      carbohydrates: "",
      sodium: "",
      protein: "",
      cholesterol: "",
      fiber: "",
    })
    setEditingRecipe(null)
    setShowForm(false)
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-xl">Loading recipes...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="px-4 sm:px-6 lg:px-8">
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <div className="flex">
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">Connection Error</h3>
              <div className="mt-2 text-sm text-red-700">
                <p>{error}</p>
              </div>
              <div className="mt-4">
                <button
                  onClick={fetchRecipes}
                  className="bg-red-100 px-3 py-2 rounded-md text-sm font-medium text-red-800 hover:bg-red-200"
                >
                  Retry
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8">
      <div className="sm:flex sm:items-center">
        <div className="sm:flex-auto">
          <h1 className="text-xl font-semibold text-gray-900">Recipe Management</h1>
          <p className="mt-2 text-sm text-gray-700">Add, edit, and delete recipes in your database.</p>
        </div>
        <div className="mt-4 sm:mt-0 sm:ml-16 sm:flex-none">
          <button
            onClick={() => setShowForm(true)}
            className="inline-flex items-center justify-center rounded-md border border-transparent bg-orange-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 sm:w-auto"
          >
            Add Recipe
          </button>
        </div>
      </div>

      {/* Recipe Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-orange-50 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-10 mx-auto p-5 border w-11/12 max-w-4xl shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-medium text-gray-900">
                  {editingRecipe ? "Edit Recipe" : "Add New Recipe"}
                </h3>
                <button onClick={resetForm} className="text-gray-400 hover:text-gray-600">
                  <span className="sr-only">Close</span>
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4 max-h-96 overflow-y-auto">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Recipe ID</label>
                    <input
                      type="text"
                      name="recipe_id"
                      value={formData.recipe_id}
                      onChange={handleInputChange}
                      disabled={editingRecipe}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Recipe Name</label>
                    <input
                      type="text"
                      name="recipe_name"
                      value={formData.recipe_name}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">Image URL</label>
                  <input
                    type="url"
                    name="image_url"
                    value={formData.image_url}
                    onChange={handleInputChange}
                    className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">Ingredients (comma-separated)</label>
                  <textarea
                    name="ingredients"
                    value={formData.ingredients}
                    onChange={handleInputChange}
                    rows={3}
                    className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">Cooking Directions</label>
                  <textarea
                    name="cooking_directions"
                    value={formData.cooking_directions}
                    onChange={handleInputChange}
                    rows={4}
                    className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Calories</label>
                    <input
                      type="number"
                      step="0.1"
                      name="calories"
                      value={formData.calories}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Fat (g)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="fat"
                      value={formData.fat}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Carbs (g)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="carbohydrates"
                      value={formData.carbohydrates}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Sodium (mg)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="sodium"
                      value={formData.sodium}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Protein (g)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="protein"
                      value={formData.protein}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Cholesterol (mg)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="cholesterol"
                      value={formData.cholesterol}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Fiber (g)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="fiber"
                      value={formData.fiber}
                      onChange={handleInputChange}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="bg-white py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex justify-center py-2 px-4 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-orange-600 hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500"
                  >
                    {editingRecipe ? "Update Recipe" : "Add Recipe"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Recipes Table */}
      <div className="mt-8 flex flex-col">
        <div className="-my-2 -mx-4 overflow-x-auto sm:-mx-6 lg:-mx-8">
          <div className="inline-block min-w-full py-2 align-middle md:px-6 lg:px-8">
            <div className="overflow-hidden shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
              <table className="min-w-full divide-y divide-gray-300">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Recipe
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      ID
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Nutrition
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {recipes.map((recipe) => (
                    <tr key={recipe._id}>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <div className="flex-shrink-0 h-10 w-10">
                       <img
  className="h-10 w-10 rounded-full object-cover"
  src={`http://localhost:5000/images/${recipe.recipe_id}.jpg`}
  alt={recipe.recipe_name}
  onError={(e) => {
    e.target.src = "/placeholder.svg?height=40&width=40&text=Recipe";
  }}
/>
                          </div>
                          <div className="ml-4">
                            <div className="text-sm font-medium text-gray-900">{recipe.recipe_name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">{recipe.recipe_id}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-900">
                          {recipe.calories} cal, {recipe.protein}g protein
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium space-x-2">
                        <button onClick={() => editRecipe(recipe)} className="text-blue-600 hover:text-blue-900">
                          Edit
                        </button>
                        <button
                          onClick={() => deleteRecipe(recipe._id)}
                          className="text-red-600 hover:text-red-900"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default RecipeManagement
