import { createRequire } from 'module';

const require = createRequire(import.meta.url);

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        'xs': '375px',
      },
      colors: {
        // In-between shades used by the dark theme; Tailwind has none of these by default.
        zinc: { 650: '#494950', 750: '#333338', 850: '#1f1f23', 955: '#0c0c0e' },
        // Customer-storefront brand (maroon) — matches the header/buttons across the shopper app.
        brand: {
          DEFAULT: '#7B0A0A',
          50: '#FEF2F2',
          100: '#FDE4E4',
          200: '#FBCACA',
          300: '#F4A0A0',
          400: '#E06161',
          500: '#AE020B',
          600: '#950A0A',
          700: '#7B0A0A',
          800: '#5E0707',
          900: '#450505',
        },
        // Was a purple scale (#7C3AED) left over from a template; every primary-* class showed purple
        // against the red brand (e.g. the review "Vendor Response" box). Now the same scale as `brand`.
        primary: {
          DEFAULT: '#AE020B',
          50: '#FEF2F2',
          100: '#FDE4E4',
          200: '#FBCACA',
          300: '#F4A0A0',
          400: '#E06161',
          500: '#AE020B',
          600: '#950A0A',
          700: '#7B0A0A',
          800: '#5E0707',
          900: '#450505',
        },
        secondary: {
          DEFAULT: '#F97316',
          50: '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          300: '#FDBA74',
          400: '#FB923C',
          500: '#F97316',
          600: '#EA580C',
          700: '#C2410C',
          800: '#9A3412',
          900: '#7C2D12',
        },
        accent: {
          DEFAULT: '#10B981',
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          300: '#6EE7B7',
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
          800: '#065F46',
          900: '#064E3B',
        },
        background: {
          DEFAULT: '#F8FAFC',
        },
        card: {
          DEFAULT: '#FFFFFF',
        },
        text: {
          dark: '#212121',
          muted: '#878787',
        },
        success: {
          DEFAULT: '#059669',
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          300: '#6EE7B7',
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
          800: '#065F46',
          900: '#064E3B',
        },
        discount: {
          DEFAULT: '#FF6161',
          50: '#FFE8E8',
          100: '#FFD1D1',
          200: '#FFA3A3',
          300: '#FF7575',
          400: '#FF4747',
          500: '#FF6161',
          600: '#CC4E4E',
          700: '#993B3B',
          800: '#662828',
          900: '#331515',
        },
        dark: {
          bg: '#0D0D0D',
          card: '#1A1A1A',
          elevated: '#222222',
          border: 'rgba(220,38,38,0.25)',
          accent: '#7B0A0A',
          'accent-hover': '#AE020B',
        },
        'client-primary': '#D71920',
        'client-primary-hover': '#B51218',
        'brand-orange': '#D71920',
        'brand-navy': '#1A1A2E',
        'brand-lightOrange': '#FFF0F1',
        'brand-grey': '#5F6368',
        'brand-success': '#006600',
        'brand-error': '#CC0000',
        'admin-bg': '#0F0F12',
        'surface': '#141313',
        'surface-container-low': '#1c1b1b',
        'surface-container-high': '#2b2a2a',
        'surface-variant': '#353434',
        'on-surface': '#e5e2e1',
        'on-surface-variant': '#c4c7c7',
        'outline-variant': '#444748',
        'secondary-container': '#FF6B00',
        'on-primary-container': '#848282',
        'admin-glass': '#16161A',
        'app-bg': 'var(--app-bg)',
        'app-card': 'var(--app-card)',
        'app-text': 'var(--app-text)',
        'app-text-muted': 'var(--app-text-muted)',
        'app-border': 'var(--app-border)',
        'app-glass': 'var(--app-glass-bg)',
        'app-glass-border': 'var(--app-glass-border)',
      },
      animation: {
        spotlight: "spotlight 2s ease .75s 1 normal forwards",
        orbit: "orbit calc(var(--duration)*1s) linear infinite",
      },
      keyframes: {
        spotlight: {
          "0%": {
            opacity: 0,
            transform: "translate(-3%, -62%) scale(0.5)",
          },
          "100%": {
            opacity: 1,
            transform: "translate(-25%, -40%) scale(1)",
          },
        },
        orbit: {
          "0%": {
            transform: "rotate(0deg) translateY(calc(var(--radius) * 1px)) rotate(0deg)",
          },
          "100%": {
            transform: "rotate(360deg) translateY(calc(var(--radius) * 1px)) rotate(-360deg)",
          },
        },
      },
    },
  },
  plugins: [],
};
