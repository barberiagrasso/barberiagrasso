import { NextRequest, NextResponse } from "next/server";
import { requireGestorApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { normalizarRol, sedesGestionadas, type CuentaPanel } from "@/lib/nivelAcceso";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Lista todos los profesionales (activos e inactivos) junto con las
// sedes y servicios a los que ya están asignados, para pintar el panel
// de un solo golpe sin ida y vuelta por cada fila.
// El encargado solo ve a los barberos que trabajan en su sede.
export async function GET() {
  let yo: CuentaPanel;
  try {
    ({ admin: yo } = await requireGestorApi());
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const supabase = createAdminClient();
  const [{ data: profesionales }, { data: sedesVinculo }, { data: serviciosVinculo }, { data: accesos }] = await Promise.all([
    supabase.from("profesionales").select("*").order("nombre"),
    supabase.from("profesional_sedes").select("profesional_id, sede_id"),
    supabase.from("profesional_servicios").select("profesional_id, servicio_id"),
    // "*" y no una lista de columnas: así sigue funcionando aunque todavía
    // no se haya ejecutado supabase/anadir-nivel-encargado.sql (sede_id).
    supabase.from("admins").select("*").not("profesional_id", "is", null),
  ]);

  const gestionadas = sedesGestionadas(yo);
  const conAsignaciones = (profesionales ?? [])
    .map((p) => {
      const cuenta = (accesos ?? []).find((a) => a.profesional_id === p.id);
      const rol = cuenta ? normalizarRol(cuenta.rol, cuenta.sede_id) : null;
      return {
        ...p,
        sede_ids: (sedesVinculo ?? []).filter((v) => v.profesional_id === p.id).map((v) => v.sede_id as string),
        servicio_ids: (serviciosVinculo ?? []).filter((v) => v.profesional_id === p.id).map((v) => v.servicio_id),
        usuario: cuenta?.usuario ?? null,
        // Nivel de acceso de su cuenta del panel (null = sin acceso).
        nivel: rol,
        nivel_sede_id: rol === "encargado" ? ((cuenta?.sede_id as string | null) ?? null) : null,
        es_mi_cuenta: Boolean(cuenta && cuenta.id === yo.id),
      };
    })
    .filter((p) => gestionadas === null || p.sede_ids.some((s: string) => gestionadas.includes(s)));

  return NextResponse.json({ profesionales: conAsignaciones });
}

// Alta de un barbero nuevo. Si lo da de alta un encargado, queda ya
// asignado a su sede (si no, ni él mismo podría verlo después).
export async function POST(request: NextRequest) {
  let yo: CuentaPanel;
  try {
    ({ admin: yo } = await requireGestorApi());
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const body = await request.json().catch(() => null);
  if (!body?.nombre) return NextResponse.json({ error: "Falta el nombre." }, { status: 400 });

  const supabase = createAdminClient();
  const { data: profesional, error } = await supabase
    .from("profesionales")
    .insert({ nombre: body.nombre, activo: true })
    .select("*")
    .single();

  if (error) {
    const mensaje = error.code === "23505" ? "Ya existe un profesional con ese nombre." : "No se pudo crear el profesional.";
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }
  const sedeIds: string[] = [];
  if (yo.rol === "encargado" && yo.sede_id) {
    const { error: errorSede } = await supabase
      .from("profesional_sedes")
      .insert({ profesional_id: profesional.id, sede_id: yo.sede_id });
    if (errorSede) {
      await supabase.from("profesionales").delete().eq("id", profesional.id);
      return NextResponse.json({ error: "No se pudo crear el profesional." }, { status: 500 });
    }
    sedeIds.push(yo.sede_id);
  }
  return NextResponse.json({ profesional: { ...profesional, sede_ids: sedeIds, servicio_ids: [] } });
}
