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

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentUpgrade: false,
  },
  async headers() {
    return [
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
