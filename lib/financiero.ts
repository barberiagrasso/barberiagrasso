// Lógica pura de la pestaña Financiero (/admin/financiero): el resultado
// del mes de cada sede. Sin "server-only" a propósito (como
// lib/comisiones.ts): la usan la API, la pantalla y los tests.
//
//   Facturación (dinero cobrado)
//   − IVA incluido en esa facturación
//   − Comisiones de los barberos (servicios + productos)
//   − Gastos del mes (apuntados a mano, uno a uno, por categoría)
//   = RESULTADO

import { calcularComision, type TramoComision } from "@/lib/comisiones";
import { calcularComisionProductos } from "@/lib/productos";
import { precioCitaCentimos } from "@/lib/precios";
import { cerosPorFormaPago, repartoCita, type FormaPago } from "@/lib/formasPago";

/** Los precios de las citas llevan el IVA dentro (servicios de peluquería: 21 %). */
export const IVA_PORCENTAJE = 21;

/**
 * Primer mes que lleva Financiero (pedido del dueño, 19/11/2026): los
 * gastos se apuntan desde octubre de 2026. Antes no hay gastos en este
 * sistema, así que esos meses no se enseñan (saldrían con el resultado
 * inflado).
 */
export const MES_INICIO_FINANCIERO = "2026-10";

/** Meses de un año que lleva Financiero ("YYYY-MM"), desde MES_INICIO_FINANCIERO. */
export function mesesDelAnio(anio: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`).filter(
    (m) => m >= MES_INICIO_FINANCIERO,
  );
}

/**
 * Los trimestres de un año con sus meses (solo los que lleva Financiero:
 * en 2026, únicamente el 4T con octubre, noviembre y diciembre).
 */
export function trimestresDelAnio(anio: number): { trimestre: 1 | 2 | 3 | 4; meses: string[] }[] {
  const porTrimestre = new Map<number, string[]>();
  for (const m of mesesDelAnio(anio)) {
    const t = Math.ceil(Number(m.slice(5, 7)) / 3);
    porTrimestre.set(t, [...(porTrimestre.get(t) ?? []), m]);
  }
  return [...porTrimestre.entries()].map(([t, meses]) => ({ trimestre: t as 1 | 2 | 3 | 4, meses }));
}

/** Años con pestaña: desde el de inicio hasta el siguiente al actual (para ir apuntando por adelantado). */
export function aniosFinanciero(anioActual: number): number[] {
  const desde = Number(MES_INICIO_FINANCIERO.slice(0, 4));
  const hasta = Math.max(anioActual + 1, desde);
  return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
}

// ---------------------------------------------------------------------------
// Tipos que viajan de la API a la pantalla
// ---------------------------------------------------------------------------

/** Mismas categorías que el dashboard financiero anterior (grasso-saas). */
export const CATEGORIAS_GASTO = [
  { valor: "fijo", etiqueta: "Gasto Fijo" },
  { valor: "suscripcion", etiqueta: "Apps / Suscripciones" },
  { valor: "producto", etiqueta: "Productos Empresa" },
  { valor: "otro", etiqueta: "Otro" },
] as const;

export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number]["valor"];

export function etiquetaCategoria(categoria: string): string {
  return CATEGORIAS_GASTO.find((c) => c.valor === categoria)?.etiqueta ?? categoria;
}

export function esCategoriaGasto(valor: unknown): valor is CategoriaGasto {
  return CATEGORIAS_GASTO.some((c) => c.valor === valor);
}

export interface GastoFinanciero {
  id: string;
  /** "YYYY-MM-DD": el gasto cuenta en el mes de esta fecha. */
  fecha: string;
  concepto: string;
  categoria: CategoriaGasto;
  importeCentimos: number;
  notas: string | null;
  /** ¿La factura lleva IVA (21 %)? Ese IVA se recupera en el modelo 303, así que no es coste. */
  conIva: boolean;
}

export interface MesFinanciero {
  mes: string; // "YYYY-MM"
  facturacionCentimos: number;
  /** La facturación repartida por forma de pago (efectivo, tarjeta, Bizum…); suma la facturación. */
  facturacionPorForma: Record<FormaPago, number>;
  citas: number;
  /** IVA que va dentro de lo cobrado a los clientes (repercutido). */
  ivaCobradoCentimos: number;
  /** IVA que va dentro de los gastos con IVA (soportado: se recupera). */
  ivaGastosCentimos: number;
  /** IVA a pagar a Hacienda (estimación del modelo 303) = cobrado − de los gastos. */
  ivaCentimos: number;
  comisionesCentimos: number;
  gastosCentimos: number;
  gastosPorCategoria: Record<CategoriaGasto, number>;
  resultadoCentimos: number;
}

export interface BarberoFinanciero {
  profesionalId: string | null; // null = citas sin barbero asignado
  nombre: string;
  facturacionCentimos: number;
  citas: number;
  ticketMedioCentimos: number;
  /** % del tramo que le toca este mes (por su facturación TOTAL, todas las sedes). null = ningún tramo. */
  tramoPorcentaje: number | null;
  comisionCentimos: number;
}

export interface DatosFinanciero {
  sedeId: string;
  mes: string;
  ivaPorcentaje: number;
  actual: MesFinanciero;
  anterior: MesFinanciero;
  barberos: BarberoFinanciero[];
  /** Los gastos apuntados en el mes elegido, por fecha. */
  gastos: GastoFinanciero[];
  /** Todos los gastos de la sede (todos los meses), por fecha — para la lista de gastos por mes. */
  gastosSede: GastoFinanciero[];
  /** Conceptos ya usados en cualquier mes (con su categoría), para sugerirlos al apuntar. */
  conceptosUsados: ConceptoUsado[];
  /** Los meses del año del mes elegido desde MES_INICIO_FINANCIERO (los futuros, con todo a 0). */
  anual: MesFinanciero[];
  /** false si la tabla fin_gastos todavía no existe en la base de datos. */
  gastosDisponibles: boolean;
}

// ---------------------------------------------------------------------------
// Cálculos sencillos
// ---------------------------------------------------------------------------

/** Parte de IVA que va dentro de un importe con IVA incluido. */
export function ivaIncluidoCentimos(totalConIvaCentimos: number, porcentaje: number = IVA_PORCENTAJE): number {
  if (totalConIvaCentimos <= 0 || porcentaje <= 0) return 0;
  return Math.round((totalConIvaCentimos * porcentaje) / (100 + porcentaje));
}

export function ticketMedioCentimos(totalCentimos: number, citas: number): number {
  return citas > 0 ? Math.round(totalCentimos / citas) : 0;
}

/**
 * Dinero que entró de verdad por una cita completada — el MISMO criterio
 * que Informes → Ingresos (app/api/admin/informes/resumen/route.ts), para
 * que las dos pestañas den la misma facturación: servicio + complementos
 * (o el precio final corregido a mano, ya con el descuento), más los
 * productos vendidos en esa cita. Si se pagó con saldo de fidelización no
 * entró dinero por el servicio. Distinto de ingresoCitaCentimos
 * (lib/facturacionCita.ts), que mide lo que COMISIONA el barbero.
 */
export function ingresoRealCitaCentimos(c: {
  saldoCanjeadoCentimos: number;
  precioFinalCentimos: number | null;
  precioServicioCentimos: number;
  extrasCentimos: number;
  productosCentimos: number;
}): number {
  if (c.saldoCanjeadoCentimos > 0) return 0;
  const automatico = c.precioServicioCentimos + c.extrasCentimos;
  return precioCitaCentimos(c.precioFinalCentimos, automatico) + c.productosCentimos;
}

// ---------------------------------------------------------------------------
// Gastos
// ---------------------------------------------------------------------------

/**
 * Los gastos de un mes "YYYY-MM", ordenados por fecha, con su total, el
 * total por categoría y el IVA que llevan dentro los que tienen IVA.
 */
export function gastosDelMes(gastos: GastoFinanciero[], mes: string, ivaPorcentaje: number = IVA_PORCENTAJE) {
  const delMes = gastos.filter((g) => g.fecha.slice(0, 7) === mes).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const porCategoria = Object.fromEntries(CATEGORIAS_GASTO.map((c) => [c.valor, 0])) as Record<CategoriaGasto, number>;
  for (const g of delMes) porCategoria[g.categoria] += g.importeCentimos;
  return {
    gastos: delMes,
    totalCentimos: delMes.reduce((acc, g) => acc + g.importeCentimos, 0),
    porCategoria,
    ivaCentimos: delMes.reduce((acc, g) => acc + (g.conIva ? ivaIncluidoCentimos(g.importeCentimos, ivaPorcentaje) : 0), 0),
  };
}

export interface ConceptoUsado {
  concepto: string;
  categoria: CategoriaGasto;
  conIva: boolean;
}

/** Conceptos distintos ya usados (el último uso manda en la categoría y el IVA), en orden alfabético. */
export function conceptosUsados(gastos: GastoFinanciero[]): ConceptoUsado[] {
  const porClave = new Map<string, ConceptoUsado & { fecha: string }>();
  for (const g of gastos) {
    const clave = g.concepto.trim().toLowerCase();
    const previo = porClave.get(clave);
    if (!previo || g.fecha >= previo.fecha) {
      porClave.set(clave, { concepto: g.concepto.trim(), categoria: g.categoria, conIva: g.conIva, fecha: g.fecha });
    }
  }
  return [...porClave.values()]
    .map(({ concepto, categoria, conIva }) => ({ concepto, categoria, conIva }))
    .sort((a, b) => a.concepto.localeCompare(b.concepto, "es"));
}

/**
 * Pagos de impuestos que NO llevan IVA: si el concepto se parece a uno de
 * estos, el formulario desmarca solo la casilla "Con IVA".
 */
export function pareceGastoSinIva(concepto: string): boolean {
  return /\b(iva|303|111|115|impuestos?|hacienda|aeat|seguridad social|seguros?|n[oó]minas?|tasas?)\b/i.test(concepto);
}

// ---------------------------------------------------------------------------
// Resultado del mes
// ---------------------------------------------------------------------------

export function calcularMes(params: {
  mes: string;
  facturacionCentimos: number;
  citas: number;
  comisionesCentimos: number;
  gastos: GastoFinanciero[];
  ivaPorcentaje?: number;
  facturacionPorForma?: Record<FormaPago, number>;
}): MesFinanciero {
  const ivaPorcentaje = params.ivaPorcentaje ?? IVA_PORCENTAJE;
  const { totalCentimos, porCategoria, ivaCentimos: ivaGastosCentimos } = gastosDelMes(params.gastos, params.mes, ivaPorcentaje);
  const ivaCobradoCentimos = ivaIncluidoCentimos(params.facturacionCentimos, ivaPorcentaje);
  // Lo que se paga a Hacienda es el IVA cobrado menos el de los gastos;
  // así el resultado = facturación sin IVA − comisiones − gastos sin IVA.
  const ivaCentimos = ivaCobradoCentimos - ivaGastosCentimos;
  return {
    mes: params.mes,
    facturacionCentimos: params.facturacionCentimos,
    facturacionPorForma: params.facturacionPorForma ?? cerosPorFormaPago(),
    citas: params.citas,
    ivaCobradoCentimos,
    ivaGastosCentimos,
    ivaCentimos,
    comisionesCentimos: params.comisionesCentimos,
    gastosCentimos: totalCentimos,
    gastosPorCategoria: porCategoria,
    resultadoCentimos: params.facturacionCentimos - ivaCentimos - params.comisionesCentimos - totalCentimos,
  };
}

// ---------------------------------------------------------------------------
// Citas → facturación y comisiones por mes, sede y barbero
// ---------------------------------------------------------------------------

/** Una cita completada, ya reducida a lo que necesita Financiero. */
export interface CitaFinanciero {
  mes: string; // "YYYY-MM" en hora de Madrid
  sedeId: string;
  profesionalId: string | null;
  nombreProfesional: string;
  /** Dinero cobrado (ingresoRealCitaCentimos). */
  ingresoRealCentimos: number;
  /** Base de su comisión por servicios (ingresoCitaCentimos de lib/facturacionCita.ts). */
  comisionableCentimos: number;
  /** Productos vendidos en la cita (base de la comisión de productos). */
  productosCentimos: number;
  /** citas.metodo_pago (null en citas antiguas) y, en los mixtos, el reparto de cita_pagos. */
  metodoPago: string | null;
  pagos: { metodo: string; importeCentimos: number }[];
}

export interface SedeMesAgregado {
  facturacionCentimos: number;
  /** Facturación de la sede repartida por forma de pago (mismo reparto que Informes → Formas de pago). */
  porForma: Record<FormaPago, number>;
  citas: number;
  comisionesCentimos: number;
  barberos: BarberoFinanciero[];
}

/**
 * Agrupa las citas de un mes por sede y calcula la comisión de cada
 * barbero en cada sede, con el MISMO criterio que la pestaña Comisiones:
 * el tramo se elige con lo que el barbero comisiona en TOTAL en el mes
 * (sumando las dos sedes) y ese % se aplica a lo de cada sede. Así la
 * comisión de un barbero en Las Ciudades + Los Molinos = la que ve en
 * Comisiones (± 1 céntimo de redondeo por sede). Los productos llevan
 * su % plano (lib/productos.ts).
 *
 * `citasDelMes` deben ser TODAS las del mes (todas las sedes); devuelve
 * un mapa sedeId → agregado.
 */
export function agregarMes(
  citasDelMes: CitaFinanciero[],
  tramos: TramoComision[],
  porcentajeProductos: number,
): Map<string, SedeMesAgregado> {
  // 1) Total comisionable de cada barbero en el mes (todas las sedes) → su tramo.
  const totalComisionable = new Map<string, number>();
  for (const c of citasDelMes) {
    if (!c.profesionalId) continue;
    totalComisionable.set(c.profesionalId, (totalComisionable.get(c.profesionalId) ?? 0) + c.comisionableCentimos);
  }
  const porcentajeTramo = new Map<string, number | null>();
  for (const [id, total] of totalComisionable) {
    porcentajeTramo.set(id, calcularComision(total, tramos).tramo?.porcentaje ?? null);
  }

  // 2) Acumula por sede y barbero.
  interface Acum {
    nombre: string;
    facturacion: number;
    citas: number;
    comisionable: number;
    productos: number;
  }
  const porSede = new Map<string, Map<string, Acum>>();
  const porFormaSede = new Map<string, Record<FormaPago, number>>();
  const SIN_BARBERO = "__sin_barbero__";
  for (const c of citasDelMes) {
    const porForma = porFormaSede.get(c.sedeId) ?? cerosPorFormaPago();
    for (const parte of repartoCita({ metodoPago: c.metodoPago, totalCentimos: c.ingresoRealCentimos, pagos: c.pagos })) {
      porForma[parte.forma] += parte.importeCentimos;
    }
    porFormaSede.set(c.sedeId, porForma);

    const barberos = porSede.get(c.sedeId) ?? new Map<string, Acum>();
    const clave = c.profesionalId ?? SIN_BARBERO;
    const a = barberos.get(clave) ?? {
      nombre: c.profesionalId ? c.nombreProfesional : "Sin barbero asignado",
      facturacion: 0,
      citas: 0,
      comisionable: 0,
      productos: 0,
    };
    a.facturacion += c.ingresoRealCentimos;
    a.citas += 1;
    a.comisionable += c.comisionableCentimos;
    a.productos += c.productosCentimos;
    barberos.set(clave, a);
    porSede.set(c.sedeId, barberos);
  }

  // 3) Comisión de cada barbero en cada sede.
  const resultado = new Map<string, SedeMesAgregado>();
  for (const [sedeId, barberos] of porSede) {
    const filas: BarberoFinanciero[] = [];
    for (const [clave, a] of barberos) {
      const esBarbero = clave !== SIN_BARBERO;
      const pct = esBarbero ? (porcentajeTramo.get(clave) ?? null) : null;
      const comisionServicios = pct === null ? 0 : Math.round((a.comisionable * pct) / 100);
      const comisionProductos = esBarbero ? calcularComisionProductos(a.productos, porcentajeProductos) : 0;
      filas.push({
        profesionalId: esBarbero ? clave : null,
        nombre: a.nombre,
        facturacionCentimos: a.facturacion,
        citas: a.citas,
        ticketMedioCentimos: ticketMedioCentimos(a.facturacion, a.citas),
        tramoPorcentaje: pct,
        comisionCentimos: comisionServicios + comisionProductos,
      });
    }
    filas.sort((x, y) => y.facturacionCentimos - x.facturacionCentimos);
    resultado.set(sedeId, {
      facturacionCentimos: filas.reduce((acc, f) => acc + f.facturacionCentimos, 0),
      porForma: porFormaSede.get(sedeId) ?? cerosPorFormaPago(),
      citas: filas.reduce((acc, f) => acc + f.citas, 0),
      comisionesCentimos: filas.reduce((acc, f) => acc + f.comisionCentimos, 0),
      barberos: filas,
    });
  }
  return resultado;
}

/**
 * Monta todo lo que enseña la pantalla para una sede y un mes, a partir
 * de las citas del año (todas las sedes; si el mes es enero, también las
 * de diciembre anterior para la comparación) y los gastos de esa sede.
 */
export function construirDatosFinanciero(params: {
  sedeId: string;
  mes: string;
  citas: CitaFinanciero[];
  gastos: GastoFinanciero[];
  tramos: TramoComision[];
  porcentajeProductos: number;
  gastosDisponibles: boolean;
  ivaPorcentaje?: number;
}): DatosFinanciero {
  const { sedeId, mes, citas, gastos, tramos, porcentajeProductos } = params;
  const ivaPorcentaje = params.ivaPorcentaje ?? IVA_PORCENTAJE;

  const citasPorMes = new Map<string, CitaFinanciero[]>();
  for (const c of citas) {
    const lista = citasPorMes.get(c.mes) ?? [];
    lista.push(c);
    citasPorMes.set(c.mes, lista);
  }

  const vacio: SedeMesAgregado = { facturacionCentimos: 0, porForma: cerosPorFormaPago(), citas: 0, comisionesCentimos: 0, barberos: [] };
  const agregadoDe = (m: string) => agregarMes(citasPorMes.get(m) ?? [], tramos, porcentajeProductos).get(sedeId) ?? vacio;
  const mesDe = (m: string, ag: SedeMesAgregado) =>
    calcularMes({
      mes: m,
      facturacionCentimos: ag.facturacionCentimos,
      citas: ag.citas,
      comisionesCentimos: ag.comisionesCentimos,
      gastos,
      ivaPorcentaje,
      facturacionPorForma: ag.porForma,
    });

  const anual = mesesDelAnio(Number(mes.slice(0, 4))).map((m) => mesDe(m, agregadoDe(m)));

  const agActual = agregadoDe(mes);
  const mesAnterior = mesAnteriorStr(mes);

  return {
    sedeId,
    mes,
    ivaPorcentaje,
    actual: mesDe(mes, agActual),
    anterior: mesDe(mesAnterior, agregadoDe(mesAnterior)),
    barberos: agActual.barberos,
    gastos: gastosDelMes(gastos, mes).gastos,
    gastosSede: [...gastos].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    conceptosUsados: conceptosUsados(gastos),
    anual,
    gastosDisponibles: params.gastosDisponibles,
  };
}

// ---------------------------------------------------------------------------
// Beneficio neto (pestaña "Beneficio Neto ★" dentro de Financiero)
// ---------------------------------------------------------------------------

// Sin Impuesto de Sociedades (pedido del dueño, 19/11/2026): el beneficio
// neto es lo que queda después de IVA, comisiones y gastos.

export interface BeneficioNeto {
  /** Cuántos meses suma (1 = un mes; más = un periodo, p. ej. el TOTAL del año). */
  meses: number;
  facturacionCentimos: number;
  citas: number;
  ivaCobradoCentimos: number;
  ivaGastosCentimos: number;
  ivaCentimos: number;
  comisionesCentimos: number;
  gastosCentimos: number;
  gastosPorCategoria: Record<CategoriaGasto, number>;
  /** Facturación − IVA a Hacienda − comisiones − gastos. */
  beneficioNetoCentimos: number;
  /** Beneficio neto / facturación, en % con un decimal. null sin facturación. */
  margenPct: number | null;
}

/** Suma unos meses y calcula su beneficio neto. */
export function calcularBeneficioNeto(meses: MesFinanciero[]): BeneficioNeto {
  const suma = (f: (m: MesFinanciero) => number) => meses.reduce((acc, m) => acc + f(m), 0);
  const gastosPorCategoria = Object.fromEntries(
    CATEGORIAS_GASTO.map((c) => [c.valor, suma((m) => m.gastosPorCategoria[c.valor])]),
  ) as Record<CategoriaGasto, number>;
  const facturacionCentimos = suma((m) => m.facturacionCentimos);
  const beneficioNetoCentimos = suma((m) => m.resultadoCentimos);
  return {
    meses: meses.length,
    facturacionCentimos,
    citas: suma((m) => m.citas),
    ivaCobradoCentimos: suma((m) => m.ivaCobradoCentimos),
    ivaGastosCentimos: suma((m) => m.ivaGastosCentimos),
    ivaCentimos: suma((m) => m.ivaCentimos),
    comisionesCentimos: suma((m) => m.comisionesCentimos),
    gastosCentimos: suma((m) => m.gastosCentimos),
    gastosPorCategoria,
    beneficioNetoCentimos,
    margenPct: facturacionCentimos > 0 ? Math.round((beneficioNetoCentimos / facturacionCentimos) * 1000) / 10 : null,
  };
}

// ---------------------------------------------------------------------------
// IVA por trimestre (estimación del modelo 303)
// ---------------------------------------------------------------------------

export interface IvaTrimestre {
  anio: number;
  trimestre: 1 | 2 | 3 | 4;
  /** Los 3 meses del trimestre ("YYYY-MM"). */
  meses: string[];
  /** Meses del trimestre con datos en Financiero (el 4T de 2026 empieza en octubre). */
  mesesConDatos: string[];
  /** true si el trimestre entero es anterior a MES_INICIO_FINANCIERO (no hay datos en este sistema). */
  antesDeFinanciero: boolean;
  cobradoCentimos: number;
  gastosCentimos: number;
  /** Cobrado − de los gastos. Negativo = sale a devolver / compensar. */
  aPagarCentimos: number;
  /** Cuándo se presenta el modelo 303 de ese trimestre. */
  plazo: string;
}

const PLAZOS_303 = ["del 1 al 20 de abril", "del 1 al 20 de julio", "del 1 al 20 de octubre", "del 1 al 30 de enero"];

/**
 * Los 4 trimestres de un año, siempre (1T a 4T), con el IVA de los meses
 * que lleva Financiero (`anual`). Los trimestres anteriores a
 * MES_INICIO_FINANCIERO salen a cero y marcados como antesDeFinanciero.
 */
export function ivaPorTrimestre(anual: MesFinanciero[], anio: number): IvaTrimestre[] {
  return ([1, 2, 3, 4] as const).map((t) => {
    const meses = [0, 1, 2].map((i) => `${anio}-${String((t - 1) * 3 + i + 1).padStart(2, "0")}`);
    const conDatos = anual.filter((m) => meses.includes(m.mes));
    const cobrado = conDatos.reduce((acc, m) => acc + m.ivaCobradoCentimos, 0);
    const gastos = conDatos.reduce((acc, m) => acc + m.ivaGastosCentimos, 0);
    return {
      anio,
      trimestre: t,
      meses,
      mesesConDatos: conDatos.map((m) => m.mes),
      antesDeFinanciero: meses[2] < MES_INICIO_FINANCIERO,
      cobradoCentimos: cobrado,
      gastosCentimos: gastos,
      aPagarCentimos: cobrado - gastos,
      plazo: `${PLAZOS_303[t - 1]} de ${t === 4 ? anio + 1 : anio}`,
    };
  });
}

/**
 * Reparte el IVA cobrado de un periodo entre las formas de pago, en
 * proporción a lo facturado con cada una. Es informativo (para ver cuánto
 * IVA lleva lo cobrado con tarjeta, Bizum, efectivo…): la suma es
 * EXACTAMENTE el IVA total, que sigue saliendo de toda la facturación. El
 * céntimo que sobre o falte por redondeo va a la forma con más facturación.
 */
export function ivaCobradoPorForma(porForma: Record<FormaPago, number>, ivaTotalCentimos: number): Record<FormaPago, number> {
  const resultado = cerosPorFormaPago();
  const formas = Object.keys(porForma) as FormaPago[];
  const facturacionTotal = formas.reduce((acc, f) => acc + porForma[f], 0);
  if (facturacionTotal <= 0) return resultado;
  for (const f of formas) resultado[f] = Math.round((ivaTotalCentimos * porForma[f]) / facturacionTotal);
  const diferencia = ivaTotalCentimos - formas.reduce((acc, f) => acc + resultado[f], 0);
  if (diferencia !== 0) {
    const mayor = formas.reduce((a, b) => (porForma[b] > porForma[a] ? b : a));
    resultado[mayor] += diferencia;
  }
  return resultado;
}

export function mesAnteriorStr(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}
