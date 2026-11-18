/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        needle: {
          orange: '#FF5500',
          dark: '#07060A',
          card: '#121218',
        }
      }
    },
  },
  plugins: [],
}
