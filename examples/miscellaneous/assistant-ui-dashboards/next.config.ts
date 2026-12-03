import type { NextConfig } from "next";

export default {
  turbopack: { root: process.cwd() },
  // With THESYS_BASE_URL set, such as a local stack, the browser reaches it through this app's
  // origin, so it needs no CORS setup. The page tells the browser to do so.
  async rewrites() {
    const base = process.env.THESYS_BASE_URL?.replace(/\/+$/, "");
    return base ? [{ source: "/v1/:path*", destination: `${base}/v1/:path*` }] : [];
  },
} satisfies NextConfig;
