import { cookies } from "next/headers";
import { CLEAR_SITE_DATA, SESSION_COOKIE_DELETE, redirectTo } from "@/lib/cookie-names";

/**
 * La sesión dejó de valer en el backend pero la cookie sigue en el navegador. Un Server
 * Component no puede borrarla; sin esta ruta, proxy.ts mandaría de /login a / en bucle.
 */
export async function GET() {
  (await cookies()).delete(SESSION_COOKIE_DELETE);
  const response = redirectTo("/login?motivo=expirada");
  for (const [key, value] of Object.entries(CLEAR_SITE_DATA)) response.headers.set(key, value);
  return response;
}
