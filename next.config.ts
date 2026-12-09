import type { NextConfig } from "next";

// Every page here reads live data for one person, so the app renders on each request.
// Cache Components is left off on purpose; turn it on later if pages need prerendered shells.
const nextConfig: NextConfig = {
  // The dev badge sits on top of the page corner, so it is off.
  devIndicators: false,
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
