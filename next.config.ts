import type { NextConfig } from "next";

// Orígenes que la app necesita de verdad (revisados en el código el
// 01/12/2026): su propio dominio, Supabase (datos y fotos), Google
// Analytics/Tag Manager y Google Wallet. Todo lo demás queda bloqueado.
// Next.js necesita 'unsafe-inline' en scripts/estilos mientras no se
// activen nonces (obligaría a que ninguna página sea estática); por eso
// esta política va primero en modo "solo informar" (Report-Only): el
// navegador anota en la consola lo que bloquearía, sin romper nada, y
// cuando se compruebe en la versión de pruebas se pasa a obligatoria.
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const CSP_ESTRICTA = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${SUPABASE} https://www.googletagmanager.com https://*.google-analytics.com https://pay.google.com`,
  "font-src 'self' data:",
  `connect-src 'self' blob: data: ${SUPABASE} https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  // "upgrade-insecure-requests" se añadirá al pasarla a obligatoria: en
  // modo informe el navegador la ignora y avisa en la consola.
].join("; ");

const nextConfig: NextConfig = {
  // No anunciar la tecnología en cada respuesta (hallazgo F-4).
  poweredByHeader: false,
  // El service worker (public/sw.js) tiene que revisarse en cada visita:
  // si algún proxy o el propio navegador lo cachea un tiempo largo, una
  // actualización suya puede tardar días en llegarle a un cliente que ya
  // tiene la app instalada. Los archivos con hash de /_next/static/ (los
  // que el propio sw.js sí cachea) no llevan este problema porque cambian
  // de nombre en cada build.
  async headers() {
    return [
      // Cabeceras de seguridad en todas las páginas (auditoría 22/11/2026):
      // nadie puede meter la app dentro de otra web para engañar a un
      // cliente (clickjacking), el navegador fuerza siempre HTTPS y no se
      // filtran direcciones internas al salir hacia otras webs.
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
          // F-3: aislamiento entre ventanas y recursos de otros sitios.
          // COEP (require-corp) NO se activa a propósito: rompería las fotos
          // de Supabase y Google, que no mandan la cabecera que exige.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
        ],
      },
      // F-2: política estricta OBLIGATORIA en la parte de clientes
      // (comprobada por David en consola el 10/12/2026: portada, reserva,
      // acceso y perfil sin avisos). Sustituye a la mínima de arriba.
      {
        source: "/((?!admin).*)",
        headers: [{ key: "Content-Security-Policy", value: CSP_ESTRICTA + "; upgrade-insecure-requests" }],
      },
      // En el panel sigue en modo informe hasta comprobarlo.
      {
        source: "/admin/:path*",
        headers: [{ key: "Content-Security-Policy-Report-Only", value: CSP_ESTRICTA }],
      },
      // El panel y sus API nunca deben aparecer en buscadores ni guardarse.
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
