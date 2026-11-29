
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
      {
        // Páginas recebem a CSP com nonce em src/proxy.ts; as rotas de API
        // (excluídas do proxy) só devolvem JSON e nunca executam conteúdo.
        source: "/api/:path*",
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }],
      },
    ];
  },
};

export default config;
