"use client"
import { LogOut, Menu, X, User, ChefHat } from "lucide-react"

const LINKS = [
  { href: "#home", label: "Find recipes" },
  { href: "#recipes", label: "Browse" },
]

const Header = ({
  currentUser,
  setShowLoginModal,
  setShowSignupModal,
  handleLogout,
  isMenuOpen,
  setIsMenuOpen,
  setShowProfileModal,
}) => {
  const ghost = "inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium text-stone-700 hover:bg-stone-100 transition-colors"
  const primary = "inline-flex items-center gap-2 px-5 py-2 rounded-full text-sm font-semibold bg-orange-600 text-white hover:bg-orange-700 transition-colors"

  return (
    <header className="bg-white/80 backdrop-blur border-b border-stone-200 sticky top-0 z-40">
      <nav className="max-w-6xl mx-auto px-4 sm:px-6" aria-label="Main">
        <div className="flex justify-between items-center h-16">
          <a href="#home" className="flex items-center gap-2 font-bold text-xl text-stone-900">
            <span className="grid place-items-center w-8 h-8 rounded-lg bg-orange-600 text-white">
              <ChefHat size={18} />
            </span>
            FlavorFuse
          </a>

          <div className="hidden md:flex items-center gap-1">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} className={ghost}>{l.label}</a>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-2">
            {currentUser ? (
              <>
                <button onClick={() => setShowProfileModal(true)} className={ghost}>
                  <User size={16} /> Saved recipes
                </button>
                <button onClick={handleLogout} className={ghost}>
                  <LogOut size={16} /> Log out
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setShowLoginModal(true)} className={ghost}>Log in</button>
                <button onClick={() => setShowSignupModal(true)} className={primary}>Sign up</button>
              </>
            )}
          </div>

          <button
            className="md:hidden p-2 text-stone-700"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-label={isMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={isMenuOpen}
          >
            {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {isMenuOpen && (
          <div className="md:hidden pb-4 space-y-1 border-t border-stone-100 pt-3">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setIsMenuOpen(false)} className={`${ghost} w-full`}>
                {l.label}
              </a>
            ))}
            {currentUser ? (
              <>
                <button onClick={() => { setShowProfileModal(true); setIsMenuOpen(false) }} className={`${ghost} w-full`}>
                  <User size={16} /> Saved recipes
                </button>
                <button onClick={handleLogout} className={`${ghost} w-full`}>
                  <LogOut size={16} /> Log out
                </button>
              </>
            ) : (
              <div className="flex gap-2 pt-2">
                <button onClick={() => { setShowLoginModal(true); setIsMenuOpen(false) }} className={`${ghost} flex-1 justify-center border border-stone-200`}>Log in</button>
                <button onClick={() => { setShowSignupModal(true); setIsMenuOpen(false) }} className={`${primary} flex-1 justify-center`}>Sign up</button>
              </div>
            )}
          </div>
        )}
      </nav>
    </header>
  )
}

export default Header
