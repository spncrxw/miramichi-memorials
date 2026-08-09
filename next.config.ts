import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client"],
  images: {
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
