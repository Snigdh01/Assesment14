import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#07080d', 900: '#0c0e15', 850: '#12141d', 800: '#191c27', 700: '#262a38' },
        ember: { 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706' }
      },
      fontFamily: {
        display: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif']
      },
      boxShadow: {
        card: '0 18px 40px -20px rgba(0,0,0,0.85)'
      },
      keyframes: {
        shimmer: { '0%': { opacity: '0.5' }, '50%': { opacity: '0.9' }, '100%': { opacity: '0.5' } }
      },
      animation: { shimmer: 'shimmer 1.6s ease-in-out infinite' }
    }
  },
  plugins: []
};

export default config;
