import { NextRequest, NextResponse } from "next/server";
import { gestorDeProfesionalApi } from "@/lib/nivelAccesoServidor";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Igual que en servicios: no hay DELETE. Un profesional con citas ya
// creadas no se puede borrar (la base de datos lo impide), así que se
// desactiva en su lugar y deja de ofrecerse como opción nueva.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Dueño, o encargado si este barbero trabaja en su sede (lib/nivelAcceso.ts).
  const acceso = await gestorDeProfesionalApi(id);
  if (acceso.respuesta) return acceso.respuesta;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Cuerpo inválido." }, { status: 400 });

  const campos: Record<string, unknown> = {};
  if ("nombre" in body) {
    const nombre = typeof body.nombre === "string" ? body.nombre.trim() : "";
    if (!nombre) return NextResponse.json({ error: "El nombre no puede quedar vacío." }, { status: 400 });
    campos.nombre = nombre;
  }
  if ("activo" in body) campos.activo = body.activo;
  if (Object.keys(campos).length === 0) {
    return NextResponse.json({ error: "No hay campos que actualizar." }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: profesional, error } = await supabase
    .from("profesionales")
    .update(campos)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    const mensaje = error.code === "23505" ? "Ya existe un profesional con ese nombre." : "No se pudo actualizar.";
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }
  return NextResponse.json({ profesional });
}
