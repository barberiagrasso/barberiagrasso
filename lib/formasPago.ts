// Lógica pura de Informes → "Formas de pago": cuánto se cobró, y en
// cuántas citas, con cada forma de pago. Sin "server-only" (como
// lib/comisiones.ts): la usan la API, la pantalla y los tests.
//
// De dónde sale la forma de pago (ver app/api/admin/citas/[id]/finalizar):
//  - citas.metodo_pago: efectivo | tarjeta | bizum | bono | otro, o
//    "mixto" cuando se pagó con varios a la vez;
//  - cita_pagos: SOLO en los mixtos, el importe exacto de cada parte
//    (servicio + productos ya repartidos, suman el total cobrado).
// El importe de cada cita es el MISMO que usa Informes → Ingresos
// (ingresoRealCitaCentimos en lib/financiero.ts), para que cuadren.

export const FORMAS_PAGO = [
  { valor: "efectivo", etiqueta: "Efectivo" },
  { valor: "tarjeta", etiqueta: "Tarjeta" },
  { valor: "bizum", etiqueta: "Bizum" },
  { valor: "bono", etiqueta: "Bono" },
  { valor: "otro", etiqueta: "Otro" },
  { valor: "sin_indicar", etiqueta: "Sin indicar" },
] as const;

export type FormaPago = (typeof FORMAS_PAGO)[number]["valor"];

export function etiquetaFormaPago(forma: FormaPago): string {
  return FORMAS_PAGO.find((f) => f.valor === forma)?.etiqueta ?? forma;
}

/** Una cita cobrada, ya reducida a lo que necesita este informe. */
export interface CitaCobrada {
  id: string;
  fecha: string; // "YYYY-MM-DD" (hora de Madrid)
  hora: string; // "HH:mm"
  cliente: string;
  barbero: string;
  /** citas.metodo_pago tal cual (null en citas antiguas cerradas sin indicarlo). */
  metodoPago: string | null;
  /** Lo cobrado en la cita (mismo criterio que Ingresos). */
  totalCentimos: number;
  /** Solo en pagos mixtos: el reparto guardado en cita_pagos. */
  pagos: { metodo: string; importeCentimos: number }[];
}

/** Una parte del cobro de una cita: con qué forma de pago y cuánto. */
export interface ParteCobro {
  forma: FormaPago;
  importeCentimos: number;
}

function normalizar(metodo: string | null): FormaPago {
  if (metodo === null || metodo === "") return "sin_indicar";
  return (FORMAS_PAGO.some((f) => f.valor === metodo) ? metodo : "otro") as FormaPago;
}

/**
 * Cómo se cobró una cita, en partes. Un pago normal es una sola parte con
 * el total; un mixto, una parte por cada método de cita_pagos. Si un
 * mixto no tuviera reparto guardado, va entero a "Sin indicar" para que
 * el total no se pierda.
 */
export function repartoCita(c: Pick<CitaCobrada, "metodoPago" | "totalCentimos" | "pagos">): ParteCobro[] {
  if (c.metodoPago === "mixto") {
    if (c.pagos.length === 0) return [{ forma: "sin_indicar", importeCentimos: c.totalCentimos }];
    // Si se repite un método, se juntan sus importes.
    const porForma = new Map<FormaPago, number>();
    for (const p of c.pagos) {
      const forma = normalizar(p.metodo);
      porForma.set(forma, (porForma.get(forma) ?? 0) + p.importeCentimos);
    }
    return [...porForma.entries()].map(([forma, importeCentimos]) => ({ forma, importeCentimos }));
  }
  return [{ forma: normalizar(c.metodoPago), importeCentimos: c.totalCentimos }];
}

export interface TotalFormaPago {
  forma: FormaPago;
  importeCentimos: number;
  /** Citas en las que se usó esta forma de pago (un mixto cuenta en cada una de las suyas). */
  citas: number;
  /** % del dinero total cobrado en el rango, con un decimal. */
  porcentaje: number;
}

export interface DiaFormasPago {
  fecha: string;
  porForma: Record<FormaPago, number>;
  totalCentimos: number;
}

export interface ResumenFormasPago {
  totalCentimos: number;
  totalCitas: number;
  /** Citas pagadas con más de un método. */
  citasMixtas: number;
  /** Una fila por forma de pago, en el orden de FORMAS_PAGO. */
  porForma: TotalFormaPago[];
  /** Un día por fila (solo días con cobros), de más antiguo a más reciente. */
  porDia: DiaFormasPago[];
}

/** Un importe a 0 por cada forma de pago. */
export function cerosPorFormaPago(): Record<FormaPago, number> {
  return ceros();
}

function ceros(): Record<FormaPago, number> {
  return Object.fromEntries(FORMAS_PAGO.map((f) => [f.valor, 0])) as Record<FormaPago, number>;
}

export function resumirFormasPago(citas: CitaCobrada[]): ResumenFormasPago {
  const importe = ceros();
  const numCitas = ceros();
  const dias = new Map<string, Record<FormaPago, number>>();
  let citasMixtas = 0;

  for (const c of citas) {
    const partes = repartoCita(c);
    if (partes.length > 1) citasMixtas += 1;
    const dia = dias.get(c.fecha) ?? ceros();
    for (const p of partes) {
      importe[p.forma] += p.importeCentimos;
      numCitas[p.forma] += 1;
      dia[p.forma] += p.importeCentimos;
    }
    dias.set(c.fecha, dia);
  }

  const totalCentimos = Object.values(importe).reduce((a, b) => a + b, 0);
  return {
    totalCentimos,
    totalCitas: citas.length,
    citasMixtas,
    porForma: FORMAS_PAGO.map((f) => ({
      forma: f.valor,
      importeCentimos: importe[f.valor],
      citas: numCitas[f.valor],
      porcentaje: totalCentimos > 0 ? Math.round((importe[f.valor] / totalCentimos) * 1000) / 10 : 0,
    })),
    porDia: [...dias.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([fecha, porForma]) => ({ fecha, porForma, totalCentimos: Object.values(porForma).reduce((a, b) => a + b, 0) })),
  };
}

/** Las citas en las que se usó una forma de pago, con el importe de esa parte. Más recientes primero. */
export function citasConForma(citas: CitaCobrada[], forma: FormaPago): (CitaCobrada & { importeFormaCentimos: number; mixta: boolean })[] {
  const resultado: (CitaCobrada & { importeFormaCentimos: number; mixta: boolean })[] = [];
  for (const c of citas) {
    const partes = repartoCita(c);
    const parte = partes.find((p) => p.forma === forma);
    if (parte) resultado.push({ ...c, importeFormaCentimos: parte.importeCentimos, mixta: partes.length > 1 });
  }
  return resultado.sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));
}
