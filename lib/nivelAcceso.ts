// Niveles de acceso al panel (pedido del 10/12/2026):
//
// - "admin" (Dueño): todo, en todas las sedes.
// - "encargado": gestiona SU sede (columna admins.sede_id). Ve la agenda,
//   cierres, vacaciones, caja, stock y equipo de esa sede; ve todos los
//   clientes (son compartidos entre sedes); "Mi barbería" solo en lectura
//   (los precios son los mismos en las dos sedes, los cambia el dueño).
// - "barbero": lo suyo.
//
// Un "encargado" SIN sede asignada cuenta como "barbero": así un fallo de
// configuración nunca da más acceso del debido. Esta normalización se hace
// una sola vez al cargar la cuenta (lib/adminAuth.ts y lib/adminApiAuth.ts),
// de modo que el resto del código puede fiarse de `admin.rol` y
// `admin.sede_id` directamente.
//
// Las funciones de este archivo son puras (sin Supabase) para poder
// probarlas en lib/nivelAcceso.test.ts.

export type Rol = "admin" | "encargado" | "barbero";

export const ROLES: readonly Rol[] = ["admin", "encargado", "barbero"];

export interface CuentaConNivel {
  rol: string;
  sede_id?: string | null;
}

/** Rol efectivo de una fila de `admins`. Cualquier valor desconocido cuenta como "barbero". */
export function normalizarRol(rol: string | null | undefined, sedeId: string | null | undefined): Rol {
  if (rol === "admin") return "admin";
  if (rol === "encargado" && sedeId) return "encargado";
  return "barbero";
}

/** ¿Dueño o encargado? (quien gestiona una o varias sedes). */
export function esGestor(cuenta: CuentaConNivel): boolean {
  return cuenta.rol === "admin" || (cuenta.rol === "encargado" && Boolean(cuenta.sede_id));
}

/** Sedes que gestiona: `null` = todas (dueño); un barbero no gestiona ninguna. */
export function sedesGestionadas(cuenta: CuentaConNivel): string[] | null {
  if (cuenta.rol === "admin") return null;
  if (cuenta.rol === "encargado" && cuenta.sede_id) return [cuenta.sede_id];
  return [];
}

/** ¿Puede gestionar esta sede? Sin sede (dato que falta) solo el dueño. */
export function gestionaSede(cuenta: CuentaConNivel, sedeId: string | null | undefined): boolean {
  const sedes = sedesGestionadas(cuenta);
  if (sedes === null) return true;
  if (!sedeId) return false;
  return sedes.includes(sedeId);
}

/** Deja solo las sedes que gestiona (todas para el dueño). */
export function filtrarSedesGestionadas<T extends { id: string }>(cuenta: CuentaConNivel, sedes: T[]): T[] {
  const gestionadas = sedesGestionadas(cuenta);
  if (gestionadas === null) return sedes;
  return sedes.filter((s) => gestionadas.includes(s.id));
}

/** Un id de sede que no existe: filtrar por él no devuelve nada. */
export const SEDE_NINGUNA = "00000000-0000-0000-0000-000000000000";

/**
 * Sede de un informe (Informes, Rendimiento…): el dueño elige ("todas" o
 * una sede); el encargado ve SIEMPRE la suya, pida lo que pida en la URL.
 * Cualquier otra cuenta recibe una sede inexistente (no verá nada) — así
 * un fallo nunca acaba mostrando "todas".
 */
export function sedeDelInforme(cuenta: CuentaConNivel, pedida: string | null | undefined): string {
  const gestionadas = sedesGestionadas(cuenta);
  if (gestionadas === null) return pedida || "todas";
  return gestionadas[0] ?? SEDE_NINGUNA;
}

/**
 * ¿Puede gestionar a un profesional que trabaja en estas sedes? El dueño
 * siempre; un encargado si el profesional trabaja (también) en su sede.
 */
export function gestionaProfesional(cuenta: CuentaConNivel, sedesDelProfesional: string[]): boolean {
  const gestionadas = sedesGestionadas(cuenta);
  if (gestionadas === null) return true;
  return sedesDelProfesional.some((s) => gestionadas.includes(s));
}

/** Cuenta del panel tal y como la usa la app, ya con el rol normalizado. */
export interface CuentaPanel {
  id: string;
  nombre: string | null;
  rol: Rol;
  profesional_id: string | null;
  debe_cambiar_password: boolean;
  /** Solo para "encargado": su sede. null para el resto. */
  sede_id: string | null;
}

/**
 * Convierte la fila de `admins` (leída con select("*") para no romper si
 * la columna sede_id aún no existe en la base de datos) en la cuenta que
 * usa la app, con el rol ya normalizado.
 */
export function cuentaPanelDesdeFila(fila: Record<string, unknown>): CuentaPanel {
  const sedeFila = typeof fila.sede_id === "string" && fila.sede_id ? fila.sede_id : null;
  const rol = normalizarRol(typeof fila.rol === "string" ? fila.rol : null, sedeFila);
  return {
    id: String(fila.id),
    nombre: typeof fila.nombre === "string" ? fila.nombre : null,
    rol,
    profesional_id: typeof fila.profesional_id === "string" ? fila.profesional_id : null,
    debe_cambiar_password: fila.debe_cambiar_password === true,
    sede_id: rol === "encargado" ? sedeFila : null,
  };
}

/** Texto para la interfaz. */
export function nombreNivel(rol: string): string {
  if (rol === "admin") return "Acceso total";
  if (rol === "encargado") return "Encargado";
  return "Barbero";
}
