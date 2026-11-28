"use client"
import { useEffect } from "react"
import { X } from "lucide-react"

// maxWidth: a Tailwind max-width class. Forms use a narrow one, the saved-recipes list a wide one.
const Modal = ({ isOpen, onClose, children, maxWidth = "max-w-4xl" }) => {
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`bg-white rounded-3xl w-full ${maxWidth} max-h-[92vh] overflow-y-auto relative shadow-lift`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 grid place-items-center w-9 h-9 rounded-full text-stone-500 hover:bg-stone-100 z-10"
        >
          <X size={20} />
        </button>
        <div className="p-6 sm:p-8">{children}</div>
      </div>
    </div>
  )
}

export default Modal
