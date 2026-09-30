import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: false },
  // Workspace packages export TypeScript source, not built JS — Next must transpile them.
  transpilePackages: ["@dino/core", "@dino/react"],
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
