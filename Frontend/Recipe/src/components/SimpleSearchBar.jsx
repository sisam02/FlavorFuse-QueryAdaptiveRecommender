import React from 'react';
import { Search } from 'lucide-react';

const SimpleSearchBar = ({ searchQuery, setSearchQuery, onSearch }) => (
  <div className="max-w-2xl mx-auto px-4 py-12">
    <div className="flex gap-5">
      <input
        type="text"
        value={searchQuery}
        onChange={e => setSearchQuery(e.target.value)}
        placeholder="Search recipes..."
        className="flex-grow px-9 py-7 border-2 border-gray-200 rounded-full focus:border-orange-300 focus:outline-none text-lg"
      />
      <button
        onClick={onSearch}
        className="px-8 py-4 bg-gradient-to-r from-orange-500 to-teal-500 text-white rounded-full hover:shadow-xl transition-all flex items-center justify-center space-x-2 font-medium"
      >
        <Search size={20} />
        <span>Search</span>
      </button>
    </div>
  </div>
);

export default SimpleSearchBar;
