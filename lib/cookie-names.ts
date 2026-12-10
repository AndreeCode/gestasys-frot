/**
 * Nombres de las cookies del navegador. En producción llevan el prefijo `__Host-` (ASVS V3.3):
 * el navegador solo las acepta con Secure, Path=/ y sin Domain, así ningún subdominio puede
 * sobrescribirlas. En desarrollo (http://localhost) van sin prefijo. Hacia el backend se
 * siguen enviando como `access_token` / `device_token`.
 */
const prefix = process.env.NODE_ENV === "production" ? "__Host-" : "";

export const SESSION_COOKIE = `${prefix}access_token`;
export const DEVICE_COOKIE = `${prefix}device_token`;

/**
 * Para borrar la sesión: el navegador ignora un Set-Cookie de una cookie `__Host-` sin Secure ni
 * Path=/, también el que la vence. Con `delete(SESSION_COOKIE)` a secas la cookie quedaba viva y
 * proxy.ts redirigía / ↔ /login en bucle tras cerrar sesión.
 */
export const SESSION_COOKIE_DELETE = { name: SESSION_COOKIE, path: "/", secure: prefix !== "", httpOnly: true, sameSite: "lax" } as const;

/**
 * Redirección con Location relativa: detrás de Caddy, request.url en un Route Handler es la dirección
 * interna (https://0.0.0.0:3000), no la pública.
 */
export function redirectTo(path: string, status = 307): Response {
  return new Response(null, { status, headers: { Location: path } });
}

/**
 * Al salir, el navegador borra la caché y el almacenamiento del sitio (ASVS V14): quien use
 * después el mismo equipo no ve datos de pacientes en caché. No se incluye "cookies" para
 * conservar device_token, que identifica al navegador de confianza.
 */
export const CLEAR_SITE_DATA = { "Clear-Site-Data": '"cache", "storage"' };
