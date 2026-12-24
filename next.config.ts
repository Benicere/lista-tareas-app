import type { NextConfig } from "next";

const securityHeaders = [
  // Evita que el sitio sea embebido en iframes (clickjacking)
  { key: "X-Frame-Options", value: "DENY" },
  // Evita que el browser "adivine" el content-type (MIME sniffing)
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Solo envía el referrer al mismo origen
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Permisos mínimos de APIs del navegador
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  // HSTS: fuerza HTTPS por 1 año (solo en producción lo aplica el browser)
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  // CSP básico: bloquea recursos de orígenes no autorizados
  // 'unsafe-inline' necesario para Tailwind CSS en desarrollo
  // En producción ideal agregar nonces pero requiere configuración adicional
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'", // unsafe-eval: Next.js dev mode
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      // Solo 'self': el browser ya no habla con Supabase directo (el cliente
      // browser fue eliminado en el hardening de seguridad — todo va por /api/*).
      "connect-src 'self'",
      // Permitimos embeber utilidades-theta dentro de la sección Herramientas.
      // Sin esto, default-src 'self' bloquea el iframe con error de CSP.
      "frame-src 'self' https://utilidades-theta.vercel.app",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
