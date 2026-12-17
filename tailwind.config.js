/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Vazirmatn', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 3px rgb(15 23 42 / 0.04), 0 8px 24px -12px rgb(15 23 42 / 0.12)',
        lift: '0 2px 6px rgb(15 23 42 / 0.06), 0 20px 40px -16px rgb(15 23 42 / 0.22)',
        glow: '0 8px 24px -6px rgb(5 150 105 / 0.45)',
        'glow-lg': '0 16px 40px -8px rgb(5 150 105 / 0.5)',
      },
      backgroundImage: {
        'gradient-brand': 'linear-gradient(135deg, #059669 0%, #0d9488 55%, #0891b2 100%)',
        'gradient-hero': 'linear-gradient(120deg, #065f46 0%, #059669 45%, #0d9488 75%, #0891b2 100%)',
      },
      animation: {
        'fade-up': 'fadeUp 0.5s cubic-bezier(0.22, 1, 0.36, 1) both',
        float: 'floatY 7s ease-in-out infinite',
        'float-slow': 'floatY 11s ease-in-out infinite',
        shimmer: 'shimmer 1.6s linear infinite',
        'gradient-pan': 'gradientPan 9s ease infinite',
        'pop-in': 'popIn 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both',
      },
    },
  },
  plugins: [],
};
