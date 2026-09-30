import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: false },
  // Workspace packages export TypeScript source, not built JS — Next must transpile them.
  transpilePackages: ["@dino/core", "@dino/react"],
  // The pnpm workspace root (where pnpm-lock.yaml lives), not this app's own
  // directory — pnpm hoists nothing into examples/pantry/node_modules
  // except symlinks into the workspace root's .pnpm store, and Turbopack's
  // hermetic build refuses to follow a symlink that resolves outside
  // `turbopack.root` ("Could not find the Next.js package" otherwise).
  turbopack: { root: path.join(import.meta.dirname, "..", "..") },
};

export default nextConfig;
