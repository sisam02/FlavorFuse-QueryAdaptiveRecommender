import React from 'react';

/** Headline with the search placed straight underneath: finding recipes is the point of the app. */
const Hero = ({ children }) => (
  <section id="home" className="relative overflow-hidden">
    <div className="absolute inset-x-0 top-0 h-[28rem] bg-gradient-to-b from-orange-100/70 via-orange-50/40 to-transparent pointer-events-none" aria-hidden="true" />
    <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-14 sm:pt-20 pb-10">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
          Cook what you have.
          <span className="block text-orange-600">Eat what fits your goals.</span>
        </h1>
        <p className="mt-4 text-lg text-stone-600">
          Tell us your ingredients and nutrition limits. We rank recipes by both together, and tell you
          why each one made the list.
        </p>
      </div>
      {children}
    </div>
  </section>
);

export default Hero;
