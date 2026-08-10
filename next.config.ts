import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client"],
  images: {
    // Portraits never change once published — keep optimized copies for a
    // month instead of re-fetching from the funeral homes every minute.
    minimumCacheTTL: 2678400,
    remotePatterns: [
      { protocol: "https", hostname: "images.cwportals.com" },
      { protocol: "https", hostname: "api.mcgmedia.net" },
      { protocol: "https", hostname: "cdn.tukioswebsites.com" },
      { protocol: "https", hostname: "tukios-website-assets.s3.amazonaws.com" },
      { protocol: "https", hostname: "*.cloudfront.net" },
    ],
  },
};

export default nextConfig;
