import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireGestorApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { gestionaProfesional, sedesGestionadas, type CuentaConNivel, type CuentaPanel } from "@/lib/nivelAcceso";

// Comprobaciones de nivel de acceso que necesitan consultar la base de
// datos (qué barberos trabajan en qué sede). Las reglas puras están en
// lib/nivelAcceso.ts.

/** Sedes en las que trabaja un profesional (tabla profesional_sedes). */
export async function sedesDeProfesional(profesionalId: string): Promise<string[]> {
  const { data } = await createAdminClient()
    .from("profesional_sedes")
    .select("sede_id")
    .eq("profesional_id", profesionalId);
  return (data ?? []).map((r) => r.sede_id as string);
}

/**
 * ¿Puede gestionar a este profesional? El dueño siempre; un encargado si
 * el profesional trabaja (también) en su sede; un barbero nunca (lo suyo
 * lo comprueba cada ruta aparte).
 */
export async function puedeGestionarProfesional(
  cuenta: CuentaConNivel,
  profesionalId: string | null | undefined,
): Promise<boolean> {
  const gestionadas = sedesGestionadas(cuenta);
  if (gestionadas === null) return true;
  if (!profesionalId || gestionadas.length === 0) return false;
  return gestionaProfesional(cuenta, await sedesDeProfesional(profesionalId));
}

/**
 * Para las rutas de Equipo sobre un profesional concreto: deja pasar al
 * dueño, y al encargado solo si ese profesional trabaja en su sede.
 * Devuelve la cuenta, o la respuesta de error lista para devolver.
 */
export async function gestorDeProfesionalApi(
  profesionalId: string,
): Promise<{ admin: CuentaPanel; respuesta?: undefined } | { admin?: undefined; respuesta: NextResponse }> {
  let admin: CuentaPanel;
  try {
    ({ admin } = await requireGestorApi());
  } catch (err) {
    if (err instanceof NoAutorizadoError) return { respuesta: NextResponse.json({ error: err.message }, { status: 401 }) };
    throw err;
  }
  if (!(await puedeGestionarProfesional(admin, profesionalId))) {
    return { respuesta: NextResponse.json({ error: "Ese barbero no es de tu sede." }, { status: 403 }) };
  }
  return { admin };
}

/** IDs de los profesionales que gestiona: `null` = todos (dueño). */
export async function profesionalesGestionados(cuenta: CuentaConNivel): Promise<string[] | null> {
  const gestionadas = sedesGestionadas(cuenta);
  if (gestionadas === null) return null;
  if (gestionadas.length === 0) return [];
  const { data } = await createAdminClient()
    .from("profesional_sedes")
    .select("profesional_id")
    .in("sede_id", gestionadas);
  return [...new Set((data ?? []).map((r) => r.profesional_id as string))];
}
