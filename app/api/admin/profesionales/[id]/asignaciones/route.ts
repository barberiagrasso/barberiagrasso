import { NextRequest, NextResponse } from "next/server";
import { gestorDeProfesionalApi } from "@/lib/nivelAccesoServidor";
import { gestionaSede } from "@/lib/nivelAcceso";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Reemplaza de golpe a qué sedes y a qué servicios está asignado un
// profesional (las checkboxes del panel mandan la lista completa de ids
// marcados, no un cambio incremental). Sencillo de razonar y evita tener
// que ir fila a fila.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Dueño, o encargado si este barbero trabaja en su sede (lib/nivelAcceso.ts).
  const acceso = await gestorDeProfesionalApi(id);
  if (acceso.respuesta) return acceso.respuesta;
  const { admin } = acceso;
  const body = await request.json().catch(() => null);
  let sedeIds: string[] = Array.isArray(body?.sedeIds) ? body.sedeIds : [];
  const servicioIds: string[] = Array.isArray(body?.servicioIds) ? body.servicioIds : [];

  const supabase = createAdminClient();

  // El encargado solo puede poner o quitar SU sede; las demás sedes del
  // barbero se quedan como estaban.
  if (admin.rol !== "admin") {
    const { data: actuales } = await supabase.from("profesional_sedes").select("sede_id").eq("profesional_id", id);
    const otras = (actuales ?? []).map((r) => r.sede_id as string).filter((s) => !gestionaSede(admin, s));
    const suya = sedeIds.filter((s) => gestionaSede(admin, s));
    sedeIds = [...new Set([...otras, ...suya])];
  }

  const { error: errorBorrarSedes } = await supabase.from("profesional_sedes").delete().eq("profesional_id", id);
  const { error: errorBorrarServicios } = await supabase
    .from("profesional_servicios")
    .delete()
    .eq("profesional_id", id);
  if (errorBorrarSedes || errorBorrarServicios) {
    return NextResponse.json({ error: "No se pudieron actualizar las asignaciones." }, { status: 500 });
  }

  if (sedeIds.length > 0) {
    const { error } = await supabase
      .from("profesional_sedes")
      .insert(sedeIds.map((sedeId) => ({ profesional_id: id, sede_id: sedeId })));
    if (error) return NextResponse.json({ error: "No se pudieron guardar las sedes." }, { status: 500 });
  }
  if (servicioIds.length > 0) {
    const { error } = await supabase
      .from("profesional_servicios")
      .insert(servicioIds.map((servicioId) => ({ profesional_id: id, servicio_id: servicioId })));
    if (error) return NextResponse.json({ error: "No se pudieron guardar los servicios." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
