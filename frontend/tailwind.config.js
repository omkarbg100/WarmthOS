/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#111D2C',
        canvas: '#F5F4F0',
        accent: '#E99A43',
        verified: '#26966D',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        panel: '0 1px 2px rgba(17, 29, 44, 0.04), 0 8px 24px rgba(17, 29, 44, 0.05)',
      },
    },
  },
  plugins: [],
};
