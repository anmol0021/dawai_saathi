import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components / PPR are off on purpose: every screen here is per-user data loaded on the
  // client from our API, so a prerendered static shell gains nothing and complicates rendering.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
