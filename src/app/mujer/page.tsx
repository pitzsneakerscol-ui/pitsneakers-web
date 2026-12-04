import type { Metadata } from "next";
import GenderCatalog from "@/components/GenderCatalog";
import type { CatalogSearchParams } from "@/lib/filters";

export const metadata: Metadata = {
  title: "Sneakers para mujer",
  description:
    "Sneakers originales verificados en tallas de mujer: Nike, Jordan, Adidas, New Balance y más. La selección se actualiza sola con las tallas disponibles. Pitsneakers, Bogotá.",
};

export default function MujerPage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  return <GenderCatalog gender="mujer" searchParams={searchParams} />;
}
