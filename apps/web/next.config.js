/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Database SQLite diakses via better-sqlite3 (Node runtime, bukan Edge)
  experimental: {
    serverComponentsExternalPackages: ["better-sqlite3"],
  },
  // Cache header untuk file tile statis agar cepat di client
  async headers() {
    return [
      {
        source: "/tiles/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, immutable" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
