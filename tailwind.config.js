/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        gunmetal: {
          950: '#0b0f14',
          900: '#121821',
          850: '#171f2b',
          800: '#1e2736',
          700: '#2b3648',
          600: '#3c4a61',
        },
        safety: {
          orange: '#ff6b1a',
          amber: '#f59e0b',
        },
        pressure: {
          red: '#ef4444',
        },
        nominal: {
          green: '#22c55e',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        panel: '0 4px 24px -4px rgba(0, 0, 0, 0.55)',
      },
    },
  },
  plugins: [],
};
