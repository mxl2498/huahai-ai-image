/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        gray: {50:'#f7f6f2',100:'#eeeee9',200:'#e1e2da',300:'#b5b9b0',400:'#858980',500:'#686c65',600:'#50554e',700:'#393c37',800:'#262925',900:'#1c1e1b',950:'#131512'},
        orange: {50:'#fff1e9',100:'#ffdfcd',400:'#f58054',500:'#dd5426',600:'#bc401c',700:'#9e3417'},
      },
    },
  },
  plugins: [],
}
