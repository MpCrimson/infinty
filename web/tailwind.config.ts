import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Unslop obsidian neutral ramp + single Generous Gold accent
        paper: "#070709",
        surface: "#111114",
        elevated: "#17171B",
        hairline: "rgba(255, 255, 255, 0.09)",
        ink: "#FFFFFF",
        secondary: "#A1A1AA",
        muted: "#71717A",
        verified: "#34D399",
        "stellar-gold": "#FDDA24",
        "stellar-black": "#000000",
        "stellar-dark": "#0C0C0E",
        "stellar-offblack": "#1A1A1F",
        "stellar-teal": "#34D399",
        "stellar-alert": "#F87171",
      },
      fontFamily: {
        serif: ["var(--font-lora)", "Georgia", "Cambria", "serif"],
        sans: ["var(--font-inter)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
