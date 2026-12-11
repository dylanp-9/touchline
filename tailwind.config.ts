import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        team: {
          primary: "rgb(var(--team-primary-rgb) / <alpha-value>)",
          secondary: "rgb(var(--team-secondary-rgb) / <alpha-value>)",
          accent: "rgb(var(--team-accent-rgb) / <alpha-value>)",
          text: "rgb(var(--team-text-rgb) / <alpha-value>)",
          ink: "var(--team-on-accent)",
        },
        pitch: {
          50: "#ecfdf5",
          100: "#d1fae5",
          500: "#10b981",
          600: "#059669",
          700: "#047857",
          800: "#065f46",
          900: "#064e3b",
          950: "#022c22",
        },
      },
    },
  },
  plugins: [],
};

export default config;
