import { NextRequest, NextResponse } from "next/server";
import { requireRolAdminApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrarAuditoria } from "@/lib/auditoria";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Quitar un gasto (pestaña Financiero): deja de contar en su mes. La
// fila se queda marcada (borrado_at) en vez de desaparecer.
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let admin: { id: string; nombre: string };
  try {
    ({ admin } = await requireRolAdminApi());
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Gasto no encontrado." }, { status: 404 });

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("fin_gastos")
    .update({ borrado_at: new Date().toISOString() })
    .eq("id", id)
    .is("borrado_at", null)
    .select("id, concepto, importe_centimos, fecha")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "No se pudo quitar el gasto." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Gasto no encontrado." }, { status: 404 });

  await registrarAuditoria({
    adminId: admin.id,
    adminNombre: admin.nombre,
    accion: "quitar_gasto",
    entidad: "fin_gastos",
    entidadId: id,
    detalle: { concepto: data.concepto, importeCentimos: data.importe_centimos, fecha: data.fecha },
  });
  return NextResponse.json({ ok: true });
}
