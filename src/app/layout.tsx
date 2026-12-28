import type { Metadata, Viewport } from "next";
import { Inter, Anton, Newsreader } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AnnouncementBar from "@/components/AnnouncementBar";
import { getAllGroups } from "@/lib/products";
import { groupPromo } from "@/lib/grouping";
import { currentPromo, upcomingCampaign } from "@/lib/sale";
import FloatingSearchButton from "@/components/FloatingSearchButton";
import MobileTabBar from "@/components/MobileTabBar";
import NoInstallBanner from "@/components/NoInstallBanner";
import ChromeGate from "@/components/ChromeGate";
import ScrollProgress from "@/components/ScrollProgress";
import NativeBridge from "@/components/NativeBridge";
import MetaPixel from "@/components/MetaPixel";
import Attribution from "@/components/Attribution";
import FavSync from "@/components/cuenta/FavSync";
import { siteConfig } from "@/config/site";
import { isDbConfigured } from "@/lib/db";
import { jsonLdString, organizationJsonLd } from "@/lib/seo";

// La barra de anuncios, el menú y el inicio cambian de campaña según la hora: la página se regenera cada 5 minutos.
export const revalidate = 300;

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Letra con serifa para las fechas y los títulos de las tarjetas destacadas.
const newsreader = Newsreader({
  variable: "--font-serif",
  subsets: ["latin"],
});

const anton = Anton({
  variable: "--font-anton",
  weight: "400",
  subsets: ["latin"],
});

// viewportFit "cover": permite respetar las zonas seguras (notch, barra inferior) en celulares.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#0a0a0a",
};

export const metadata: Metadata = {
  metadataBase: siteConfig.siteUrl ? new URL(siteConfig.siteUrl) : undefined,
  title: {
    default: `${siteConfig.name} — Sneakers y Streetwear Verificados en Colombia`,
    template: `%s — ${siteConfig.name}`,
  },
  description: siteConfig.description,
  openGraph: {
    title: `${siteConfig.name} — Sneakers y Streetwear Verificados en Colombia`,
    description: siteConfig.description,
    locale: "es_CO",
    type: "website",
    siteName: siteConfig.name,
    url: siteConfig.siteUrl || undefined,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Datos reales para la barra de anuncios.
  const groups = await getAllGroups();
  const locked = process.env.SITE_LOCKED === "1";
  const latest = groups.find((g) => g.images.length > 0);
  const promo = currentPromo();
  const soon = upcomingCampaign();
  const saleLive = promo !== null && groups.some((g) => groupPromo(g) !== null);
  // Con campaña a la vista (corriendo o por arrancar) el menú muestra su nombre; si no, "Sale".
  const saleLabel = saleLive && promo.id !== "sale" ? promo.name : soon ? soon.name : saleLive ? promo.name : null;

  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${inter.variable} ${anton.variable} ${newsreader.variable} h-full antialiased`}
    >
      <head>
        {/* Aplica el modo noche guardado antes de pintar la página (evita el destello blanco). */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('pits-theme')==='dark')document.documentElement.classList.add('site-dark')}catch(e){}" }} />
        {/* Quién es la tienda, para Google (logo, contacto, redes). */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(organizationJsonLd()) }} />
      </head>
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <ChromeGate locked={locked}>
        <ScrollProgress />
        <AnnouncementBar
          latest={latest ? { name: `${latest.brand} ${latest.name}`.replace(/^(\S+) \1 /, "$1 "), slug: latest.groupSlug, image: latest.images[0]?.replace("/products/", "/products/t/") } : undefined}
          members={siteConfig.stats.whatsappMembers}
          communityUrl={siteConfig.whatsappCommunityUrl}
          promo={saleLive && promo.endsAt ? { title: promo.title, endsAt: promo.endsAt } : undefined}
          upcoming={soon ? { title: soon.title, startsAt: soon.startsAt } : undefined}
        />
        <Navbar resellerEnabled={isDbConfigured()} saleEnabled={saleLabel !== null} saleLabel={saleLabel ?? undefined} />
        </ChromeGate>
        <main className="flex-1">{children}</main>
        <NativeBridge />
        <MetaPixel />
        <Attribution />
        <FavSync />
        <ChromeGate locked={locked}>
        <Footer />
        <FloatingSearchButton />
        <MobileTabBar sellEnabled={isDbConfigured()} />
        <NoInstallBanner />
        </ChromeGate>
      </body>
    </html>
  );
}
