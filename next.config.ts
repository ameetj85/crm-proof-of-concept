import type { NextConfig } from "next";

// cacheComponents is deliberately off: every CRM page is per-user and must not be cached.
const nextConfig: NextConfig = {
  devIndicators: { position: "bottom-right" }, // bottom-left covers "Sign out"
  experimental: { serverActions: { bodySizeLimit: "2mb" } }, // CSV uploads
  serverExternalPackages: ["better-sqlite3"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
