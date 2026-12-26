/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Heebo"', '"Assistant"', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Lavi — Sound Arena (cool, tactical, energetic)
        arena: {
          bg: '#0f172a',
          surface: '#1e293b',
          accent: '#4f46e5', // indigo-600: white text passes WCAG AA (6.3:1)
          glow: '#22d3ee',
          energy: '#f59e0b',
        },
        // Niv — Animal Sound Garden (warm, soft, playful)
        garden: {
          bg: '#fef9f0',
          surface: '#ffffff',
          accent: '#078261', // white text on it passes WCAG AA (4.8:1)
          sun: '#fbbf24',
          petal: '#fb7185',
        },
        sound: {
          s: '#22d3ee',
          sh: '#a78bfa',
          ts: '#f59e0b',
          ch: '#fb7185',
        },
      },
      minHeight: {
        touch: '44px',
      },
      minWidth: {
        touch: '44px',
      },
    },
  },
  plugins: [],
};
