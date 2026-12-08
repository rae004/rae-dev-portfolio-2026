/** @type {import('tailwindcss').Config} */
// DaisyUI's stock themes, so individual colours can be adjusted below.
const stockThemes = require('daisyui/src/theming/themes')

// A stock theme with some colours replaced. Used where DaisyUI's generated
// text colour for a badge does not reach WCAG AA contrast (4.5:1) against the
// badge's background; white does.
const withColors = (name, colors) => ({ [name]: { ...stockThemes[name], ...colors } })

module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [require('@tailwindcss/typography'), require('daisyui')],
  daisyui: {
    darkTheme: 'black',
    // Curated theme list. Grouped (Dark / Color / Light) in ThemeSwitcher.
    // Keep these in sync with ThemeSwitcher.tsx and the inline FOUC-prevention
    // script in index.html.
    themes: [
      // Light (first one is DaisyUI's no-preference default)
      'corporate',
      'cmyk',
      'acid',
      'bumblebee',
      'lofi',
      // Color
      'synthwave',
      'cyberpunk',
      // info badges: 3.95:1 with the generated text colour, 5.2:1 with white
      withColors('retro', { 'info-content': '#ffffff' }),
      // Dark
      // success badges: 3.9:1 with the generated text colour, 5.1:1 with white
      withColors('black', { 'success-content': '#ffffff' }),
      // info badges: as for retro
      withColors('halloween', { 'info-content': '#ffffff' }),
      'forest',
      'dracula',
      'coffee',
    ],
  },
}
