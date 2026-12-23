import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Invitation links carry a token in the path; do not leak it to other sites.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  // Set in netlify.toml: the free plan of the hosting shows a badge in the bottom right corner.
  env: { HOST_BADGE: process.env.HOST_BADGE ?? "" },
  // a price list of 5,000 lines from a file
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  allowedDevOrigins: ["127.0.0.1"],
  // Compiles Tailwind. Without it the app builds, but has no styles.
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default createNextIntlPlugin()(nextConfig);
