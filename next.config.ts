import type { NextConfig } from "next";
const dev = process.env.NODE_ENV !== "production";
const config: NextConfig = {
  logging: { serverFunctions: false },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    localPatterns: [
      { pathname: "/art/**" },
      { pathname: "/pets/**" },
      { pathname: "/videos/**" },
      { pathname: "/api/pet-art/**" },
      { pathname: "/api/rehoming/**" },
      { pathname: "/_next/static/**" },
    ],
  },
  experimental: {
    proxyClientMaxBodySize: "41mb",
    serverActions: { bodySizeLimit: "40mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline'" +
              (dev ? " 'unsafe-eval'" : "") +
              "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'" +
              (dev ? " ws: wss:" : "") +
              "; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
};
export default config;
