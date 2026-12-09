import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { ingresoCitaCentimos, type BonoParaComision } from "@/lib/facturacionCita";
import type { TramoComision } from "@/lib/comisiones";
import {
  construirDatosFinanciero,
  ingresoRealCitaCentimos,
  mesAnteriorStr,
  type CitaFinanciero,
  type DatosFinanciero,
  type GastoFinanciero,
} from "@/lib/financiero";

const TZ = process.env.BUSINESS_TIMEZONE || "Europe/Madrid";

// Supabase devuelve como mucho 1.000 filas por consulta: las citas de un
// año se piden por páginas.
const PAGINA = 1000;

// Cada cita con lo necesario para las dos cifras (dinero cobrado y base
// de comisión), con sus complementos, productos y bono en la MISMA
// consulta, en vez de un `.in(cita_id, [...])` con miles de ids.
const SELECT_CITA =
  "id, inicio, sede_id, profesional_id, metodo_pago, saldo_canjeado_centimos, grassocoins_canjeados, precio_final_centimos, bono_id, descuento_porcentaje, " +
  "profesional:profesionales(nombre), servicio:servicios(precio_centimos), " +
  "extras:cita_extras(precio_centimos), productos:cita_productos(cantidad, precio_centimos), " +
  "bono:bonos(precio_pagado_centimos, usos_totales), pagos:cita_pagos(metodo, importe_centimos)";

interface FilaCita {
  id: string;
  inicio: string;
  sede_id: string;
  profesional_id: string | null;
  metodo_pago: string | null;
  saldo_canjeado_centimos: number;
  grassocoins_canjeados: number | null;
  precio_final_centimos: number | null;
  bono_id: string | null;
  descuento_porcentaje: number | null;
  profesional: { nombre: string } | { nombre: string }[] | null;
  servicio: { precio_centimos: number } | { precio_centimos: number }[] | null;
  extras: { precio_centimos: number }[] | null;
  productos: { cantidad: number; precio_centimos: number }[] | null;
  bono: BonoParaComision | BonoParaComision[] | null;
  pagos: { metodo: string; importe_centimos: number }[] | null;
}

function uno<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

function inicioDeMesUTC(mes: string): Date {
  return fromZonedTime(`${mes}-01T00:00:00`, TZ);
}

/** Citas completadas (sin recibo anulado) de TODAS las sedes entre dos meses, ambos incluidos. */
async function citasEntre(supabase: SupabaseClient, mesDesde: string, mesHastaExclusivo: string): Promise<CitaFinanciero[]> {
  const desde = inicioDeMesUTC(mesDesde).toISOString();
  const hasta = inicioDeMesUTC(mesHastaExclusivo).toISOString();

  const filas: FilaCita[] = [];
  for (let offset = 0; ; offset += PAGINA) {
    const { data, error } = await supabase
      .from("citas")
      .select(SELECT_CITA)
      .eq("estado", "completada")
      .is("recibo_anulado_at", null)
      .gte("inicio", desde)
      .lt("inicio", hasta)
      .order("inicio")
      .order("id")
      .range(offset, offset + PAGINA - 1);
    if (error) throw new Error(`No se pudieron leer las citas: ${error.message}`);
    const pagina = (data ?? []) as unknown as FilaCita[];
    filas.push(...pagina);
    if (pagina.length < PAGINA) break;
  }

  return filas.map((c) => {
    const extrasCentimos = (c.extras ?? []).reduce((acc, e) => acc + e.precio_centimos, 0);
    const productosCentimos = (c.productos ?? []).reduce((acc, p) => acc + p.cantidad * p.precio_centimos, 0);
    const servicio = uno(c.servicio);
    const bono = uno(c.bono);
    const bonosPorId = new Map<string, BonoParaComision>();
    if (c.bono_id && bono) bonosPorId.set(c.bono_id, bono);

    return {
      mes: formatInTimeZone(new Date(c.inicio), TZ, "yyyy-MM"),
      sedeId: c.sede_id,
      profesionalId: c.profesional_id,
      nombreProfesional: uno(c.profesional)?.nombre ?? "Sin nombre",
      ingresoRealCentimos: ingresoRealCitaCentimos({
        saldoCanjeadoCentimos: c.saldo_canjeado_centimos,
        precioFinalCentimos: c.precio_final_centimos,
        precioServicioCentimos: servicio?.precio_centimos ?? 0,
        extrasCentimos,
        productosCentimos,
      }),
      // Mismo cálculo que Comisiones (app/api/admin/comisiones/route.ts).
      comisionableCentimos: c.profesional_id
        ? ingresoCitaCentimos(c, new Map([[c.id, extrasCentimos]]), bonosPorId)
        : 0,
      productosCentimos,
      metodoPago: c.metodo_pago,
      pagos: (c.pagos ?? []).map((p) => ({ metodo: p.metodo, importeCentimos: p.importe_centimos })),
    };
  });
}

/** Gastos (no borrados) de una sede. disponible = false si la tabla aún no existe. */
async function gastosDeSede(supabase: SupabaseClient, sedeId: string): Promise<{ gastos: GastoFinanciero[]; disponible: boolean }> {
  const { data, error } = await supabase
    .from("fin_gastos")
    .select("id, fecha, concepto, categoria, importe_centimos, notas, con_iva")
    .eq("sede_id", sedeId)
    .is("borrado_at", null)
    .order("fecha");
  if (error) {
    // Lo normal aquí es que todavía no se haya ejecutado
    // supabase/anadir-financiero.sql: la pantalla sigue funcionando con
    // facturación y comisiones, y avisa de que los gastos no están activos.
    console.warn("Financiero: no se pudieron leer los gastos —", error.message);
    return { gastos: [], disponible: false };
  }
  return {
    disponible: true,
    gastos: (data ?? []).map((g) => ({
      id: g.id,
      fecha: g.fecha,
      concepto: g.concepto,
      categoria: g.categoria,
      importeCentimos: g.importe_centimos,
      notas: g.notas,
      conIva: g.con_iva !== false,
    })),
  };
}

/** Todo lo que enseña /admin/financiero para una sede y un mes. */
export async function cargarDatosFinanciero(supabase: SupabaseClient, sedeId: string, mes: string): Promise<DatosFinanciero> {
  const anio = Number(mes.slice(0, 4));
  // El año entero (para el gráfico) y, si el mes es enero, también
  // diciembre del año anterior (para comparar con el mes anterior).
  const mesDesde = mes.endsWith("-01") ? mesAnteriorStr(mes) : `${anio}-01`;
  const mesHastaExclusivo = `${anio + 1}-01`;

  const [citas, { gastos, disponible }, { data: tramosCrudos }, { data: configProductos }] = await Promise.all([
    citasEntre(supabase, mesDesde, mesHastaExclusivo),
    gastosDeSede(supabase, sedeId),
    supabase.from("comisiones_tramos").select("desde_centimos, hasta_centimos, porcentaje").order("desde_centimos"),
    supabase.from("comisiones_config_productos").select("porcentaje").eq("id", true).maybeSingle(),
  ]);

  const tramos: TramoComision[] = (tramosCrudos ?? []).map((t) => ({
    desdeCentimos: t.desde_centimos,
    hastaCentimos: t.hasta_centimos,
    porcentaje: Number(t.porcentaje),
  }));

  return construirDatosFinanciero({
    sedeId,
    mes,
    citas,
    gastos,
    tramos,
    porcentajeProductos: Number(configProductos?.porcentaje ?? 0),
    gastosDisponibles: disponible,
  });
}
