import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'sans-serif'],
        merriweather: ['var(--font-merriweather)', 'serif'],
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "gradient-conic":
          "conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
      },
      colors: {
        accent: {
          DEFAULT: "#c8376aff",
          hover: "#7a2839",
        },
      },
      spacing: {
        28: "7rem",
      },
      letterSpacing: {
        tighter: "-.04em",
      },
      fontSize: {
        "5xl": "2.5rem",
        "6xl": "2.75rem",
        "7xl": "4.5rem",
        "8xl": "6.25rem",
      },
      // Small corners. Surfaces are told apart by 1px borders; a shadow is
      // only for what floats over the page (menus, dialogs, search results).
      borderRadius: {
        DEFAULT: "2px",
        md: "3px",
        lg: "4px",
        xl: "4px",
        "2xl": "6px",
      },
      boxShadow: {
        sm: "0 1px 2px rgba(0, 0, 0, 0.06)",
        md: "0 1px 4px rgba(0, 0, 0, 0.1)",
        lg: "0 2px 8px rgba(0, 0, 0, 0.16)",
        xl: "0 4px 16px rgba(0, 0, 0, 0.2)",
      },
    },
  },
  plugins: [
    plugin(function({ addVariant }) {
      addVariant('os-mac', ':root.os-mac &');
      addVariant('os-other', ':root.os-other &');
    }),
  ],
};
export default config;
