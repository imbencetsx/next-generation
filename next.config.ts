import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  // A munkafelület korábbi címe; a régi linkek (a lekérdezési paraméterekkel együtt) továbbra is működnek.
  async redirects() {
    return [{ source: "/test/:path*", destination: "/workbench/:path*", permanent: false }];
  },
  // A prezentáció statikus fájlként él a public/presentation/ alatt; a /presentation cím közvetlenül megnyitja.
  async rewrites() {
    return [
      { source: "/presentation", destination: "/presentation/index.html" },
      { source: "/presentation/", destination: "/presentation/index.html" },
    ];
  },
  partialPrefetching: true,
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
