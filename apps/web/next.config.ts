
import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,

  // Pacote de workspace consumido como TypeScript-fonte.
  transpilePackages: ["@acolira/design-tokens"],

  // Permite acessar o Next.js pelo IP local durante o desenvolvimento.
  allowedDevOrigins: ["127.0.0.1"],

  logging: {
    incomingRequests: {
      ignore: [/\/accept-invitation(?:\?|$)/],
    },
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value:
              "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:",
          },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=(), microphone=(self)",
          },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default config;
