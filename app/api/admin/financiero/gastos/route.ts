import { NextRequest, NextResponse } from "next/server";
import { requireRolAdminApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { registrarAuditoria } from "@/lib/auditoria";
import { esCategoriaGasto } from "@/lib/financiero";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMPORTE_MAXIMO_CENTIMOS = 10_000_000; // 100.000 € — evita un cero de más por error

// Apunta un gasto de una sede (pestaña Financiero). Cuenta en el mes de su fecha.
export async function POST(request: NextRequest) {
  let admin: { id: string; nombre: string };
  try {
    ({ admin } = await requireRolAdminApi());
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const body = await request.json().catch(() => null);
  const sedeId = typeof body?.sedeId === "string" ? body.sedeId : "";
  const fecha = typeof body?.fecha === "string" ? body.fecha : "";
  const concepto = typeof body?.concepto === "string" ? body.concepto.trim() : "";
  const categoria = body?.categoria;
  const importeCentimos = Number(body?.importeCentimos);
  const notas = typeof body?.notas === "string" && body.notas.trim() ? body.notas.trim() : null;
  const conIva = body?.conIva !== false; // por defecto, con IVA

  if (!UUID.test(sedeId)) return NextResponse.json({ error: "Sede inválida." }, { status: 400 });
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(fecha)) {
    return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });
  }
  if (!concepto || concepto.length > 120) return NextResponse.json({ error: "Escribe un concepto (máx. 120 caracteres)." }, { status: 400 });
  if (!esCategoriaGasto(categoria)) return NextResponse.json({ error: "Elige una categoría." }, { status: 400 });
  if (!Number.isInteger(importeCentimos) || importeCentimos <= 0 || importeCentimos > IMPORTE_MAXIMO_CENTIMOS) {
    return NextResponse.json({ error: "El importe debe ser mayor que 0 y menor de 100.000 €." }, { status: 400 });
  }
  if (notas && notas.length > 500) return NextResponse.json({ error: "Las notas no pueden pasar de 500 caracteres." }, { status: 400 });

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("fin_gastos")
    .insert({ sede_id: sedeId, fecha, concepto, categoria, importe_centimos: importeCentimos, notas, con_iva: conIva, creado_por: admin.id })
    .select("id")
    .single();
  if (error) {
    console.error("Financiero: no se pudo guardar el gasto", error.message);
    return NextResponse.json({ error: "No se pudo guardar el gasto." }, { status: 500 });
  }

  await registrarAuditoria({
    adminId: admin.id,
    adminNombre: admin.nombre,
    accion: "crear_gasto",
    entidad: "fin_gastos",
    entidadId: data.id,
    detalle: { sedeId, fecha, concepto, categoria, importeCentimos, conIva },
  });
  return NextResponse.json({ ok: true, id: data.id });
}
