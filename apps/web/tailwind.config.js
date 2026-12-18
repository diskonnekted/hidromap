/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Palet flood-intelligence (dingin/biru untuk air, hangat untuk risiko)
        flood: {
          50: "#eff6ff",
          100: "#dbeafe",
          500: "#2563eb",
          700: "#1d4ed8",
        },
        risk: {
          low: "#fde68a",
          mid: "#fb923c",
          high: "#ef4444",
          extreme: "#b91c1c",
        },
      },
    },
  },
  plugins: [],
};
