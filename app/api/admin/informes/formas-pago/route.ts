import { NextRequest, NextResponse } from "next/server";
import { formatInTimeZone } from "date-fns-tz";
import { requireRolAdminApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseRango, TZ } from "@/lib/informes";
import { ingresoRealCitaCentimos } from "@/lib/financiero";
import { resumirFormasPago, type CitaCobrada } from "@/lib/formasPago";

export const dynamic = "force-dynamic";

// Supabase devuelve como mucho 1.000 filas por consulta: se pide por páginas
// para que un rango largo ("Este año") no se quede corto.
const PAGINA = 1000;

const SELECT =
  "id, inicio, metodo_pago, saldo_canjeado_centimos, precio_final_centimos, " +
  "cliente:clientes(nombre), profesional:profesionales(nombre), servicio:servicios(precio_centimos), " +
  "extras:cita_extras(precio_centimos), productos:cita_productos(cantidad, precio_centimos), " +
  "pagos:cita_pagos(metodo, importe_centimos)";

interface FilaCita {
  id: string;
  inicio: string;
  metodo_pago: string | null;
  saldo_canjeado_centimos: number;
  precio_final_centimos: number | null;
  cliente: { nombre: string } | { nombre: string }[] | null;
  profesional: { nombre: string } | { nombre: string }[] | null;
  servicio: { precio_centimos: number } | { precio_centimos: number }[] | null;
  extras: { precio_centimos: number }[] | null;
  productos: { cantidad: number; precio_centimos: number }[] | null;
  pagos: { metodo: string; importe_centimos: number }[] | null;
}

function uno<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

/**
 * Informes → Formas de pago: lo cobrado con cada forma de pago (efectivo,
 * tarjeta, Bizum, bono, otro) en el rango y la sede elegidos, día a día,
 * y la lista de citas para filtrar por forma de pago. Mismas citas que
 * Ingresos: completadas y sin recibo anulado.
 */
export async function GET(request: NextRequest) {
  try {
    await requireRolAdminApi();
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const params = request.nextUrl.searchParams;
  const sedeId = params.get("sedeId"); // "todas" o un id
  const desdeStr = params.get("desde");
  const hastaStr = params.get("hasta");
  if (!desdeStr || !hastaStr || !/^\d{4}-\d{2}-\d{2}$/.test(desdeStr) || !/^\d{4}-\d{2}-\d{2}$/.test(hastaStr)) {
    return NextResponse.json({ error: "Faltan desde y hasta." }, { status: 400 });
  }

  const rango = parseRango(desdeStr, hastaStr);
  const supabase = createAdminClient();

  const filas: FilaCita[] = [];
  for (let offset = 0; ; offset += PAGINA) {
    let query = supabase
      .from("citas")
      .select(SELECT)
      .eq("estado", "completada")
      .is("recibo_anulado_at", null)
      .gte("inicio", rango.desdeUTC.toISOString())
      .lte("inicio", rango.hastaUTC.toISOString());
    if (sedeId && sedeId !== "todas") query = query.eq("sede_id", sedeId);
    const { data, error } = await query.order("inicio").order("id").range(offset, offset + PAGINA - 1);
    if (error) {
      console.error("Informes/formas de pago: no se pudieron leer las citas", error.message);
      return NextResponse.json({ error: "No se pudieron leer las citas." }, { status: 500 });
    }
    const pagina = (data ?? []) as unknown as FilaCita[];
    filas.push(...pagina);
    if (pagina.length < PAGINA) break;
  }

  const citas: CitaCobrada[] = filas.map((c) => {
    const inicio = new Date(c.inicio);
    return {
      id: c.id,
      fecha: formatInTimeZone(inicio, TZ, "yyyy-MM-dd"),
      hora: formatInTimeZone(inicio, TZ, "HH:mm"),
      cliente: uno(c.cliente)?.nombre ?? "—",
      barbero: uno(c.profesional)?.nombre ?? "Sin barbero",
      metodoPago: c.metodo_pago,
      totalCentimos: ingresoRealCitaCentimos({
        saldoCanjeadoCentimos: c.saldo_canjeado_centimos,
        precioFinalCentimos: c.precio_final_centimos,
        precioServicioCentimos: uno(c.servicio)?.precio_centimos ?? 0,
        extrasCentimos: (c.extras ?? []).reduce((acc, e) => acc + e.precio_centimos, 0),
        productosCentimos: (c.productos ?? []).reduce((acc, p) => acc + p.cantidad * p.precio_centimos, 0),
      }),
      pagos: (c.pagos ?? []).map((p) => ({ metodo: p.metodo, importeCentimos: p.importe_centimos })),
    };
  });

  return NextResponse.json({ resumen: resumirFormasPago(citas), citas });
}
