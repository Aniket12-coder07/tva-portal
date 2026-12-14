/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        tva: {
          bg: 'var(--tva-bg)',
          panel: 'var(--tva-panel)',
          'panel-elevated': 'var(--tva-panel-elevated)',
          text: 'var(--tva-text)',
          muted: 'var(--tva-muted)',
          accent: 'var(--tva-accent)',
          'accent-contrast': 'var(--tva-accent-contrast)',
          secondary: 'var(--tva-secondary)',
          border: 'var(--tva-border)',
        },
      },
    },
  },
  plugins: [],
};
