import type { NextConfig } from "next";
import { demoMarkdownSourceRenames } from "./lib/ux/demo-source-files";

const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  outputFileTracingIncludes: {
    "/api/projects/*/exports/*": ["./lib/exports/fonts/*.ttf"],
    "/api/projects/*/exports": ["./lib/exports/fonts/*.ttf"],
  },
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  redirects: async () =>
    Object.entries(demoMarkdownSourceRenames).map(([previous, current]) => ({
      source: `/demo-sources/${previous}`,
      destination: `/demo-sources/${current}`,
      permanent: true,
    })),
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(self), geolocation=()",
        },
        {
          key: "Content-Security-Policy",
          value: `default-src 'self'; script-src 'self' 'unsafe-inline'${devEval}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'`,
        },
      ],
    },
  ],
};

export default nextConfig;
