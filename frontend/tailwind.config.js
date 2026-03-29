/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0f172a',
        mist: '#e2e8f0',
        accent: '#0ea5e9',
        alert: '#ef4444',
        success: '#16a34a'
      },
      boxShadow: {
        soft: '0 10px 35px rgba(15, 23, 42, 0.12)'
      }
    }
  },
  plugins: []
};
