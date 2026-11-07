/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'] },
      colors: {
        ink: { 950: '#05070a', 900: '#07090d', 850: '#0b0e14', 800: '#10141c', 750: '#151a24', 700: '#1c2230', 600: '#283041', 500: '#3a4457' },
        accent: { DEFAULT: 'rgb(var(--accent) / <alpha-value>)', soft: 'rgb(var(--accent) / 0.12)' },
      },
      boxShadow: { glow: '0 0 0 1px rgb(var(--accent) / 0.25), 0 8px 30px -10px rgb(var(--accent) / 0.45)', card: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 10px 30px -12px rgba(0,0,0,0.6)' },
      keyframes: {
        'page-in': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'none' } },
        'toast-in': { from: { opacity: '0', transform: 'translateX(24px)' }, to: { opacity: '1', transform: 'none' } },
        'pulse-ring': { '0%': { boxShadow: '0 0 0 0 rgb(239 68 68 / 0.6)' }, '100%': { boxShadow: '0 0 0 12px rgb(239 68 68 / 0)' } },
      },
      animation: { 'page-in': 'page-in .35s cubic-bezier(.2,.7,.2,1) both', 'toast-in': 'toast-in .3s ease-out both', 'pulse-ring': 'pulse-ring 1.6s infinite' },
    },
  },
  plugins: [],
};
