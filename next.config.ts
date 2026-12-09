import type { NextConfig } from "next";

// Every page here reads live data for one person, so the app renders on each request.
// Cache Components is left off on purpose; turn it on later if pages need prerendered shells.
const nextConfig: NextConfig = {
  // The dev badge sits on top of the page corner, so it is off.
  devIndicators: false,
  // Turbopack's on-disk dev cache went stale after the dev server was killed mid-write, and the next start crashed
  // on the first page ("task is missing in memory or persistent storage"). Off, so a dev start always builds clean.
  experimental: {
    turbopackFileSystemCacheForDev: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
