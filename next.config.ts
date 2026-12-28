import type { NextConfig } from "next";

const supabaseImagePattern = (() => {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!value) return [];
  try {
    return [{ protocol: "https" as const, hostname: new URL(value).hostname, pathname: "/storage/v1/object/public/project-media/projects/**" }];
  } catch {
    return [];
  }
})();

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
    serverActions: { bodySizeLimit: "6mb" },
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Resolve metadata publication checks before committing HTTP headers, so
  // unknown content returns 404 rather than a streamed 200 with a 404 UI.
  htmlLimitedBots: /.*/,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ] }];
  },
  async redirects() {
    return [{
      source: "/:path*",
      has: [{ type: "host", value: "mcwachira.com" }],
      destination: "https://www.mcwachira.com/:path*",
      permanent: true,
    }];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "raw.githubusercontent.com",
        pathname: "**",
      },
      {
        protocol: "https",
        hostname: "github.com",
        pathname: "**",
      },
      ...supabaseImagePattern,
    ],
  },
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
