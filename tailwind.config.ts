import type { Config } from "tailwindcss";

const teamAccent = "rgb(var(--team-accent-rgb) / <alpha-value>)";
const teamText = "rgb(var(--team-text-rgb) / <alpha-value>)";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-barlow)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        ink: {
          950: "#0B0B0D",
          900: "#16161A",
          800: "#1E1E23",
          700: "#2A2A30",
        },
        // Neutral near-black scale replaces the old blue-ish slate everywhere.
        slate: {
          50: "#f7f7f8",
          100: "#ededef",
          200: "#d6d6da",
          300: "#b4b4ba",
          400: "#8b8b93",
          500: "#66666e",
          600: "#46464d",
          700: "#2E2E34",
          800: "#232328",
          900: "#16161A",
          950: "#0B0B0D",
        },
        // Old generic emerald brand now follows the team kit accent.
        emerald: {
          50: teamText,
          100: teamText,
          200: teamText,
          300: teamText,
          400: teamText,
          500: teamAccent,
          600: teamAccent,
          700: teamAccent,
          800: teamAccent,
          900: teamAccent,
          950: teamAccent,
        },
        team: {
          primary: "rgb(var(--team-primary-rgb) / <alpha-value>)",
          secondary: "rgb(var(--team-secondary-rgb) / <alpha-value>)",
          accent: teamAccent,
          text: teamText,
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
      keyframes: {
        "slide-up": {
          from: { transform: "translateY(24px)", opacity: "0" },
          to: { transform: "translateY(0)", opacity: "1" },
        },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        confetti: {
          "0%": { transform: "translate(0,0) rotate(0)", opacity: "1" },
          "100%": {
            transform: "translate(var(--dx), var(--dy)) rotate(var(--rot))",
            opacity: "0",
          },
        },
      },
      animation: {
        "slide-up": "slide-up 260ms cubic-bezier(.2,.8,.2,1) both",
        "fade-in": "fade-in 200ms ease-out both",
        confetti: "confetti 900ms cubic-bezier(.2,.7,.3,1) forwards",
      },
    },
  },
  plugins: [],
};

export default config;
