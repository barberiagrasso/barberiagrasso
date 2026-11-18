import { NextRequest, NextResponse } from "next/server";
import { requireRolAdminApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { mesActualStr } from "@/lib/comisiones";
import { cargarDatosFinanciero } from "@/lib/financieroDatos";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Resultado del mes de una sede (pestaña Financiero). Solo el dueño
// (rol "admin"): una cuenta de equipo no puede ver la facturación ni
// las comisiones de sus compañeros.
export async function GET(request: NextRequest) {
  try {
    await requireRolAdminApi();
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const sedeId = request.nextUrl.searchParams.get("sedeId") ?? "";
  const mes = request.nextUrl.searchParams.get("mes") || mesActualStr();
  if (!UUID.test(sedeId)) return NextResponse.json({ error: "Sede inválida." }, { status: 400 });
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return NextResponse.json({ error: "Mes inválido." }, { status: 400 });

  try {
    const datos = await cargarDatosFinanciero(createAdminClient(), sedeId, mes);
    return NextResponse.json(datos);
  } catch (err) {
    console.error("Financiero: error calculando el mes", err);
    return NextResponse.json({ error: "No se pudo calcular el resultado del mes." }, { status: 500 });
  }
}
