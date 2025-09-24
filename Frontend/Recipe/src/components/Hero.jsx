import React from 'react';

const Hero = () => (
  <section className="py-20 px-4">
    <div className="max-w-4xl mx-auto text-center">
      <h1 className="text-5xl md:text-6xl font-bold text-gray-800 mb-6">
        Discover Your
        <span className="block bg-gradient-to-r from-orange-500 to-teal-500 bg-clip-text text-transparent">
          Perfect Recipe
        </span>
      </h1>
      <p className="text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
        Find delicious, healthy recipes based on ingredients you have or nutrition goals you want to achieve
      </p>
      <div className="relative">
        <div className="absolute -top-10 -left-10 text-4xl animate-bounce delay-100">🥑</div>
        <div className="absolute -top-5 -right-5 text-5xl animate-bounce delay-300">🍓</div>
        <div className="absolute top-10 left-1/4 text-4xl animate-bounce delay-500">🥕</div>
      </div>
    </div>
  </section>
);

export default Hero;