import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false, // R3F + imperative GSAP: avoid double-mounting the WebGL context in dev
  transpilePackages: ["three"],
};

export default nextConfig;
