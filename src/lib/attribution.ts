import "server-only";
import { cookies } from "next/headers";
import { SRC_COOKIE, cleanSource } from "@/lib/attribution-shared";

/** De dónde llegó quien está comprando (`fuente|campaña|pieza`), según la cookie que deja la página al entrar. "" si no se sabe. */
export async function readSource(): Promise<string> {
  try {
    return cleanSource((await cookies()).get(SRC_COOKIE)?.value);
  } catch {
    return "";
  }
}
