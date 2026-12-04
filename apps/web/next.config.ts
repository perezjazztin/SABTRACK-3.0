import type { NextConfig } from "next";

const NO_CACHE_HEADERS = [
  {
    key: "Cache-Control",
    value: "no-store, no-cache, must-revalidate, private",
  },
  {
    key: "Pragma",
    value: "no-cache",
  },
  {
    key: "Expires",
    value: "0",
  },
];

const apiOrigin = (process.env.INTERNAL_API_URL || (process.env.VERCEL && (process.env.NEXT_PUBLIC_API_URL || "https://sabtrack-api.vercel.app")))?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SAME_ORIGIN_API: apiOrigin ? "1" : "0" },
  async rewrites() {
    return apiOrigin ? [{ source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` }] : [];
  },
  /* config options here */
  experimental: {
    agentUpgrade: false,
  },
  async headers() {
    return [
      {
        source: "/api/v1/:path*",
        headers: NO_CACHE_HEADERS,
      },
      {
        source: "/resident/:path*",
        headers: NO_CACHE_HEADERS,
      },
      {
        source: "/staff/:path*",
        headers: NO_CACHE_HEADERS,
      },
      {
        source: "/admin/:path*",
        headers: NO_CACHE_HEADERS,
      },
    ];
  },
};

export default nextConfig;
