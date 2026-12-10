import "server-only";
import { createClient } from "@/lib/supabase/server";
import { cuentaPanelDesdeFila, esGestor } from "@/lib/nivelAcceso";

export class NoAutorizadoError extends Error {}

/**
 * Igual que requireAdmin() pero pensado para Route Handlers (app/api/...):
 * en vez de redirigir, lanza un error que la propia ruta convierte en un
 * 401/403 JSON.
 */
export async function requireAdminApi() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new NoAutorizadoError("No has iniciado sesión.");

  // select("*") para no romper si la columna sede_id aún no existe; el rol
  // se normaliza (un "encargado" sin sede cuenta como "barbero"), ver
  // lib/nivelAcceso.ts.
  const { data: fila } = await supabase.from("admins").select("*").eq("id", user.id).maybeSingle();
  if (!fila) throw new NoAutorizadoError("Tu usuario no tiene permisos de administrador.");

  return { user, admin: cuentaPanelDesdeFila(fila) };
}

/**
 * Igual que requireAdminApi(), pero además exige rol "admin". Úsalo en
 * las rutas de Equipo, Campañas, Plantillas e Informes: una cuenta de
 * equipo (rol "barbero") está autenticada y es administradora en el
 * sentido amplio, pero no debe poder leer ni escribir en estas rutas.
 */
export async function requireRolAdminApi() {
  const { user, admin } = await requireAdminApi();
  if (admin.rol !== "admin") {
    throw new NoAutorizadoError("Esta sección no está disponible para tu cuenta.");
  }
  return { user, admin };
}

/**
 * Dueño o encargado (ver lib/nivelAcceso.ts). La ruta tiene que comprobar
 * después que lo que toca es de una sede que gestiona (gestionaSede /
 * gestionaProfesional): esto solo descarta a los barberos.
 */
export async function requireGestorApi() {
  const { user, admin } = await requireAdminApi();
  if (!esGestor(admin)) {
    throw new NoAutorizadoError("Esta sección no está disponible para tu cuenta.");
  }
  return { user, admin };
}
