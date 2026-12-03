/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        muted: 'var(--muted)',
        'muted-foreground': 'var(--muted-foreground)',
        border: 'var(--border)',
        ring: 'var(--ring)',
        obsidian: {
          950: '#09090b',
          900: '#0d0e12',
          850: '#12141a',
          800: '#181a22',
        },
      },
      animation: {
        'orb-spin': 'floo-orb-spin 18s linear infinite',
        'underline-draw': 'floo-underline-draw 1.1s cubic-bezier(0.22, 1, 0.36, 1) 0.25s forwards',
        'button-sweep': 'floo-button-sweep 3.2s ease-in-out infinite',
        'caret-blink': 'floo-caret-blink 1.05s step-end infinite',
        rise: 'floo-rise 0.65s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};
