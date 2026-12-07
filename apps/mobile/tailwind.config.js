const tokens = require("./tokens")

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  darkMode: "class",
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: { ...tokens, card: tokens.surface },
      // One family per weight: Android can't pick weights out of a custom font.
      fontFamily: {
        sans: ["Urbanist_400Regular"],
        "sans-light": ["Urbanist_300Light"],
        "sans-medium": ["Urbanist_500Medium"],
        "sans-semibold": ["Urbanist_600SemiBold"],
      },
    },
  },
  plugins: [],
}
