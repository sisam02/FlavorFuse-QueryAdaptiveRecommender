"use client"
import { LogOut, Menu, X, User } from "lucide-react"
import { Link } from "react-router-dom"

const Header = ({
  currentUser,
  setShowLoginModal,
  setShowSignupModal,
  handleLogout,
  isMenuOpen,
  setIsMenuOpen,
  showProfileModal,
  setShowProfileModal,
   navigate,
}) => {
  return (
    <header className="bg-white shadow-lg border-b border-orange-100 sticky top-0 z-50">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <h1 className="text-2xl font-bold bg-gradient-to-r from-orange-500 to-teal-500 bg-clip-text text-transparent cursor-pointer">
            FlavorFuse
          </h1>

          {/* Desktop Navigation Links */}
          <div className="hidden md:flex items-center space-x-7">
            <a href="#home" className="text-lg text-gray-700 hover:text-orange-500 font-medium transition-colors">
              Home
            </a>
            <a href="#recipes" className="text-lg text-gray-700 hover:text-orange-500 font-medium transition-colors">
              Recipes
            </a>
            <a href="#recommendation" className="text-lg text-gray-700 hover:text-orange-500 font-medium transition-colors">
              Recommendation
            </a>
            <a href="#about" className="text-lg text-gray-700 hover:text-orange-500 font-medium transition-colors">
              About
            </a>
            
          </div>

          {/* Desktop Auth Buttons */}

    

          <div className="hidden md:flex items-center space-x-3">
                  {!currentUser && (
  <button
    onClick={() => navigate("/admin")}
    className="px-6 py-2 border border-orange-300 text-orange-500 rounded-full hover:bg-orange-50"
  >
    Admin
  </button>
)}
            {currentUser ? (
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => {
                    console.log("[v0] Profile button clicked, setting showProfileModal to true")
                    setShowProfileModal(true)
                  }}
                  className="flex items-center space-x-2 bg-blue-100 hover:bg-blue-200 px-4 py-2 rounded-full transition-colors"
                >
                  <User size={16} />
                  <span>Profile</span>
                </button>
                <button
                  onClick={handleLogout}
                  className="flex items-center space-x-2 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-full transition-colors"
                >
                  <LogOut size={16} />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <div className="flex space-x-3">
                <button
                  onClick={() => setShowLoginModal(true)}
                  className="px-6 py-2 border border-orange-300 text-orange-600 rounded-full hover:bg-orange-50 transition-colors"
                >
                  Login
                </button>
                <button
                  onClick={() => setShowSignupModal(true)}
                  className="px-6 py-2 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-full hover:shadow-lg transition-all"
                >
                  Sign Up
                </button>
              </div>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <div className="md:hidden">
            <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="text-gray-700 hover:text-orange-500">
              {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {isMenuOpen && (
          <div className="md:hidden bg-white border-t border-gray-200 mt-2 rounded-lg shadow-sm p-4 space-y-3">
            <a href="#home" className="block text-gray-700 hover:text-orange-500 font-medium">
              Home
            </a>
            <a href="#recipes" className="block text-gray-700 hover:text-orange-500 font-medium">
              Recipes
            </a>
            <a href="#recommendation" className="block text-gray-700 hover:text-orange-500 font-medium">
              Recommendation
            </a>
            <a href="#about" className="block text-gray-700 hover:text-orange-500 font-medium">
              About
            </a>
             {/* <Link to="/admin">Admin</Link> */}

            {currentUser ? (
              <div className="space-y-2 pt-2">
                <button
                  onClick={() => {
                    console.log("[v0] Mobile profile button clicked, setting showProfileModal to true")
                    setShowProfileModal(true)
                    setIsMenuOpen(false)
                  }}
                  className="block w-full text-left px-4 py-2 bg-blue-100 text-blue-600 rounded-full hover:bg-blue-200"
                >
                  Profile
                </button>
                <button onClick={handleLogout} className="w-full text-left text-red-600 font-medium hover:underline">
                  Logout
                </button>
              </div>
            ) : (
              <div className="space-y-2 pt-2">
                <button
                  onClick={() => setShowLoginModal(true)}
                  className="block w-full px-4 py-2 border border-orange-300 text-orange-600 rounded-full hover:bg-orange-50"
                >
                  Login
                </button>
                <button
                  onClick={() => setShowSignupModal(true)}
                  className="block w-full px-4 py-2 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-full"
                >
                  Sign Up
                </button>
              </div>
            )}
          </div>
        )}
      </nav>
    </header>
  )
}

export default Header
