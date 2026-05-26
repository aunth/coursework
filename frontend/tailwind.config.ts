import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      colors: {
        bg: {
          base: '#0b0e14',
          panel: '#11151c',
          raised: '#161b24',
          hover: '#1c2230',
        },
        edge: '#222a39',
        ink: {
          DEFAULT: '#e6edf3',
          dim: '#8b96a9',
          mute: '#5b6679',
        },
        accent: {
          DEFAULT: '#f0b90b', // Binance yellow — the project pays homage
          fade: '#f0b90b30',
        },
        up: '#26a69a',
        down: '#ef5350',
      },
    },
  },
  plugins: [],
};

export default config;
