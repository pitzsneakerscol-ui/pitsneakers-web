import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "i\.postimg\.cc",
      },
    ],
    minimumCacheTTL: 2592000,
  },
  // Las fotos de verificación de un pedido (hasta 8, ya reducidas) viajan en un formulario del admin: el límite por defecto es 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Las fotos del catálogo llevan una huella en el nombre (NOMBRE\.1a2b3c4d\.webp): si la foto cambia, cambia el nombre\.
  // Por eso el navegador puede guardarlas un año sin volver a preguntar (antes revalidaba cada una en cada visita)\.
  // Fichas que cambiaron de dirección al corregirles la marca (14 dic 2026): los enlaces viejos llevan a la ficha nueva.
  async redirects() {
    const moved: [string, string][] = [
      ["new-balance-p6000-metallic-silver", "nike-p6000-metallic-silver"],
      ["adidas-ys-01-black", "yeezy-ys-01-black"],
      ["adidas-ys-01-cream", "yeezy-ys-01-cream"],
      ["adidas-yzy-01-cream", "yeezy-yzy-01-cream"],
      ["adidas-x-bad-bunny-jellyfish-blue", "adidas-x-pharrell-williams-jellyfish-blue"],
      ["adidas-x-bad-bunny-jellyfish-black", "adidas-x-pharrell-williams-jellyfish-black"],
    ];
    return moved.map(([from, to]) => ({ source: `/producto/${from}`, destination: `/producto/${to}`, permanent: true }));
  },
  async headers() {
    const larga = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
    return [
      { source: "/products/:file([^/]+\\.[0-9a-f]{8}\\.webp)", headers: larga },
      { source: "/products/t/:file([^/]+\\.[0-9a-f]{8}\\.webp)", headers: larga },
    ];
  },
};

export default nextConfig;
