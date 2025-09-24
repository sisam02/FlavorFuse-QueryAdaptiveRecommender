"use client"
import Modal from "./Modal"
import Profile from "./Profile"

const ProfileModal = ({
  isOpen,
  onClose,
  currentUser,
  bookmarkedRecipes,
  recipesData,
  onRecipeClick,
  onRemoveBookmark,
  onUpdateProfile,
}) => {
  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <div className="max-h-[80vh] overflow-y-auto">
        <Profile
          currentUser={currentUser}
          bookmarkedRecipes={bookmarkedRecipes}
          recipesData={recipesData}
          onRecipeClick={onRecipeClick}
          onRemoveBookmark={onRemoveBookmark}
          onUpdateProfile={onUpdateProfile}
        />
      </div>
    </Modal>
  )
}

export default ProfileModal
