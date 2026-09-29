import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Type and lint errors fail the build. A POC that ships broken types is not a POC.
  typescript: { ignoreBuildErrors: false },
  // Pin the workspace root — a lockfile in a parent directory otherwise makes
  // Turbopack guess, and it guesses wrong.
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
