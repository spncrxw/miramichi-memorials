import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Portraits are already sized by Cloudflare Images variants (lib/images.ts);
    // the few not yet copied load straight from the funeral homes' CDNs.
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "imagedelivery.net" },
      { protocol: "https", hostname: "images.cwportals.com" },
      { protocol: "https", hostname: "api.mcgmedia.net" },
      { protocol: "https", hostname: "cdn.tukioswebsites.com" },
      { protocol: "https", hostname: "tukios-website-assets.s3.amazonaws.com" },
      { protocol: "https", hostname: "*.cloudfront.net" },
    ],
  },
};

export default nextConfig;
