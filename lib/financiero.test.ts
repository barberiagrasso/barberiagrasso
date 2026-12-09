import { describe, expect, it } from "vitest";
import {
  agregarMes,
  calcularBeneficioNeto,
  calcularMes,
  conceptosUsados,
  construirDatosFinanciero,
  gastosDelMes,
  ingresoRealCitaCentimos,
  ivaCobradoPorForma,
  ivaIncluidoCentimos,
  ivaPorTrimestre,
  aniosFinanciero,
  mesAnteriorStr,
  mesesDelAnio,
  pareceGastoSinIva,
  ticketMedioCentimos,
  trimestresDelAnio,
  type CitaFinanciero,
  type GastoFinanciero,
} from "./financiero";
import { calcularComision, type TramoComision } from "./comisiones";

const TRAMOS: TramoComision[] = [
  { desdeCentimos: 0, hastaCentimos: 330000, porcentaje: 38 },
  { desdeCentimos: 330000, hastaCentimos: 400000, porcentaje: 40 },
  { desdeCentimos: 400000, hastaCentimos: null, porcentaje: 42 },
];

function cita(p: Partial<CitaFinanciero>): CitaFinanciero {
  return {
    mes: "2026-11",
    sedeId: "lc",
    profesionalId: "ana",
    nombreProfesional: "Ana",
    ingresoRealCentimos: 2000,
    comisionableCentimos: 2000,
    productosCentimos: 0,
    metodoPago: "tarjeta",
    pagos: [],
    ...p,
  };
}

function gasto(p: Partial<GastoFinanciero>): GastoFinanciero {
  return { id: "g", fecha: "2026-11-01", concepto: "Alquiler local", categoria: "fijo", importeCentimos: 100000, notas: null, conIva: true, ...p };
}

describe("ivaIncluidoCentimos", () => {
  it("saca el 21 % que va dentro de un precio con IVA", () => {
    expect(ivaIncluidoCentimos(12100)).toBe(2100); // 121 € → 21 € de IVA
    expect(ivaIncluidoCentimos(0)).toBe(0);
  });
});

describe("ticketMedioCentimos", () => {
  it("divide la facturación entre las citas, y 0 sin citas", () => {
    expect(ticketMedioCentimos(10000, 4)).toBe(2500);
    expect(ticketMedioCentimos(5000, 0)).toBe(0);
  });
});

describe("ingresoRealCitaCentimos (mismo criterio que Informes)", () => {
  const base = { saldoCanjeadoCentimos: 0, precioFinalCentimos: null, precioServicioCentimos: 1500, extrasCentimos: 500, productosCentimos: 0 };
  it("servicio + complementos + productos", () => {
    expect(ingresoRealCitaCentimos({ ...base, productosCentimos: 1200 })).toBe(3200);
  });
  it("el precio final corregido a mano manda sobre el automático, y los productos se suman aparte", () => {
    expect(ingresoRealCitaCentimos({ ...base, precioFinalCentimos: 1800, productosCentimos: 1000 })).toBe(2800);
  });
  it("pagada con saldo de fidelización: no entró dinero", () => {
    expect(ingresoRealCitaCentimos({ ...base, saldoCanjeadoCentimos: 2000, productosCentimos: 1000 })).toBe(0);
  });
});

describe("gastos por mes", () => {
  const gastos = [
    gasto({ id: "a", fecha: "2026-11-01", concepto: "Alquiler local", categoria: "fijo", importeCentimos: 122400 }),
    gasto({ id: "b", fecha: "2026-11-03", concepto: "Electricidad", categoria: "fijo", importeCentimos: 17250 }),
    gasto({ id: "c", fecha: "2026-11-02", concepto: "Booksy", categoria: "suscripcion", importeCentimos: 5000 }),
    gasto({ id: "d", fecha: "2026-11-20", concepto: "Makro", categoria: "producto", importeCentimos: 78000 }),
    gasto({ id: "e", fecha: "2026-10-01", concepto: "Alquiler local", categoria: "fijo", importeCentimos: 122400 }),
  ];

  it("cada gasto cuenta solo en el mes de su fecha, ordenados por fecha", () => {
    const r = gastosDelMes(gastos, "2026-11");
    expect(r.gastos.map((g) => g.id)).toEqual(["a", "c", "b", "d"]);
    expect(r.totalCentimos).toBe(122400 + 17250 + 5000 + 78000);
  });

  it("suma por categoría (las que no tienen gastos quedan a 0)", () => {
    const r = gastosDelMes(gastos, "2026-11");
    expect(r.porCategoria).toEqual({ fijo: 139650, suscripcion: 5000, producto: 78000, otro: 0 });
  });

  it("sugiere cada concepto una vez, con la categoría de su último uso", () => {
    const r = conceptosUsados([
      ...gastos,
      gasto({ id: "f", fecha: "2026-09-01", concepto: "electricidad ", categoria: "otro" }),
    ]);
    expect(r.map((c) => c.concepto)).toEqual(["Alquiler local", "Booksy", "Electricidad", "Makro"]);
    expect(r.find((c) => c.concepto === "Electricidad")?.categoria).toBe("fijo");
  });
});

describe("calcularMes", () => {
  it("resultado = facturación − IVA a Hacienda − comisiones − gastos del mes", () => {
    const m = calcularMes({
      mes: "2026-11",
      facturacionCentimos: 1210000, // 12.100 € → 2.100 € de IVA cobrado
      citas: 300,
      comisionesCentimos: 400000,
      gastos: [
        gasto({ importeCentimos: 121000, conIva: true }), // 1.210 € → 210 € de IVA que se recupera
        gasto({ categoria: "otro", fecha: "2026-11-20", importeCentimos: 30000, conIva: false }),
        gasto({ fecha: "2026-10-01", importeCentimos: 999900 }), // de octubre: no cuenta
      ],
    });
    expect(m.ivaCobradoCentimos).toBe(210000);
    expect(m.ivaGastosCentimos).toBe(21000);
    expect(m.ivaCentimos).toBe(189000);
    expect(m.gastosCentimos).toBe(151000);
    expect(m.gastosPorCategoria.fijo).toBe(121000);
    expect(m.gastosPorCategoria.otro).toBe(30000);
    expect(m.resultadoCentimos).toBe(1210000 - 189000 - 400000 - 151000);
    // Es lo mismo que: facturación sin IVA − comisiones − gastos sin IVA
    expect(m.resultadoCentimos).toBe(1000000 - 400000 - (100000 + 30000));
  });
});

describe("agregarMes: comisiones por sede", () => {
  it("el tramo sale del total del barbero en las DOS sedes, y lo de cada sede suma lo de Comisiones", () => {
    // Ana: 2.000 € en Las Ciudades + 1.500 € en Los Molinos = 3.500 € → tramo 40 %
    const citas = [
      ...Array.from({ length: 100 }, () => cita({ sedeId: "lc", comisionableCentimos: 2000, ingresoRealCentimos: 2000 })),
      ...Array.from({ length: 75 }, () => cita({ sedeId: "lm", comisionableCentimos: 2000, ingresoRealCentimos: 2000 })),
    ];
    const r = agregarMes(citas, TRAMOS, 0);
    const lc = r.get("lc")!.barberos[0];
    const lm = r.get("lm")!.barberos[0];
    expect(lc.tramoPorcentaje).toBe(40);
    expect(lm.tramoPorcentaje).toBe(40);
    expect(lc.comisionCentimos).toBe(80000); // 40 % de 2.000 €
    expect(lm.comisionCentimos).toBe(60000); // 40 % de 1.500 €

    const enComisiones = calcularComision(350000, TRAMOS).comisionCentimos;
    expect(Math.abs(lc.comisionCentimos + lm.comisionCentimos - enComisiones)).toBeLessThanOrEqual(2);
  });

  it("suma la comisión de productos y cuenta facturación, citas y ticket medio por sede", () => {
    const r = agregarMes(
      [
        cita({ ingresoRealCentimos: 3000, comisionableCentimos: 2000, productosCentimos: 1000 }),
        cita({ ingresoRealCentimos: 2000, comisionableCentimos: 2000 }),
      ],
      TRAMOS,
      10,
    );
    const sede = r.get("lc")!;
    expect(sede.facturacionCentimos).toBe(5000);
    expect(sede.citas).toBe(2);
    expect(sede.barberos[0].ticketMedioCentimos).toBe(2500);
    // 38 % de 40 € + 10 % de 10 € de productos
    expect(sede.comisionesCentimos).toBe(1520 + 100);
  });

  it("las citas sin barbero suman facturación pero no comisión", () => {
    const r = agregarMes([cita({ profesionalId: null, ingresoRealCentimos: 2500 })], TRAMOS, 10);
    const sede = r.get("lc")!;
    expect(sede.facturacionCentimos).toBe(2500);
    expect(sede.comisionesCentimos).toBe(0);
    expect(sede.barberos[0].nombre).toBe("Sin barbero asignado");
  });
});

describe("construirDatosFinanciero", () => {
  it("da el mes elegido, el anterior (también de diciembre para enero) y los 12 meses del año", () => {
    const datos = construirDatosFinanciero({
      sedeId: "lc",
      mes: "2027-01",
      citas: [cita({ mes: "2026-12", ingresoRealCentimos: 5000 }), cita({ mes: "2027-01", ingresoRealCentimos: 7000 }), cita({ mes: "2027-01", sedeId: "lm" })],
      gastos: [gasto({ fecha: "2026-12-01", importeCentimos: 1000 }), gasto({ fecha: "2027-01-15", importeCentimos: 2500 })],
      tramos: TRAMOS,
      porcentajeProductos: 0,
      gastosDisponibles: true,
    });
    expect(datos.actual.facturacionCentimos).toBe(7000); // la cita de Los Molinos no cuenta
    expect(datos.anterior.mes).toBe("2026-12");
    expect(datos.anterior.facturacionCentimos).toBe(5000);
    expect(datos.anual).toHaveLength(12);
    expect(datos.anual[0].mes).toBe("2027-01");
    expect(datos.gastosSede).toHaveLength(2);
    expect(datos.gastos).toHaveLength(1);
    expect(datos.actual.gastosCentimos).toBe(2500);
    expect(datos.anterior.gastosCentimos).toBe(1000);
  });

  it("mesAnteriorStr cruza de año", () => {
    expect(mesAnteriorStr("2026-01")).toBe("2025-12");
    expect(mesAnteriorStr("2026-11")).toBe("2026-10");
  });
});

describe("meses y años que lleva Financiero (desde octubre de 2026)", () => {
  it("2026 solo tiene octubre, noviembre y diciembre; 2027, los 12 meses", () => {
    expect(mesesDelAnio(2026)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(mesesDelAnio(2027)).toHaveLength(12);
  });

  it("hay pestaña para 2026 y para el año siguiente al actual", () => {
    expect(aniosFinanciero(2026)).toEqual([2026, 2027]);
    expect(aniosFinanciero(2027)).toEqual([2026, 2027, 2028]);
  });

  it("el gráfico de 2026 empieza en octubre", () => {
    const datos = construirDatosFinanciero({
      sedeId: "lc",
      mes: "2026-11",
      citas: [],
      gastos: [],
      tramos: TRAMOS,
      porcentajeProductos: 0,
      gastosDisponibles: true,
    });
    expect(datos.anual.map((m) => m.mes)).toEqual(["2026-10", "2026-11", "2026-12"]);
  });
});

describe("calcularBeneficioNeto", () => {
  const mes = (m: string, facturacion: number, resultadoGastos: number) =>
    calcularMes({
      mes: m,
      facturacionCentimos: facturacion,
      citas: 10,
      comisionesCentimos: 0,
      gastos: [gasto({ fecha: `${m}-01`, importeCentimos: resultadoGastos, conIva: false })],
    });

  it("suma los meses: facturación, IVA, gastos por categoría y beneficio", () => {
    const oct = mes("2026-10", 1210000, 300000); // 12.100 € − 2.100 € IVA − 3.000 € = 7.000 €
    const nov = mes("2026-11", 605000, 600000); //  6.050 € − 1.050 € IVA − 6.000 € = −1.000 €
    const b = calcularBeneficioNeto([oct, nov]);
    expect(b.meses).toBe(2);
    expect(b.facturacionCentimos).toBe(1815000);
    expect(b.ivaCentimos).toBe(315000);
    expect(b.gastosPorCategoria.fijo).toBe(900000);
    expect(b.beneficioNetoCentimos).toBe(600000); // 7.000 € − 1.000 €
    expect(b.citas).toBe(20);
  });

  it("el beneficio neto es lo que queda después de IVA, comisiones y gastos (sin Impuesto de Sociedades)", () => {
    expect(calcularBeneficioNeto([mes("2026-10", 1210000, 300000)]).beneficioNetoCentimos).toBe(700000);
    expect(calcularBeneficioNeto([mes("2026-11", 605000, 600000)]).beneficioNetoCentimos).toBe(-100000);
  });

  it("margen = beneficio neto / facturación; sin meses todo es 0 y el margen null", () => {
    expect(calcularBeneficioNeto([mes("2026-10", 1210000, 300000)]).margenPct).toBe(57.9);
    const vacio = calcularBeneficioNeto([]);
    expect(vacio.beneficioNetoCentimos).toBe(0);
    expect(vacio.margenPct).toBeNull();
  });
});

describe("IVA por trimestre (modelo 303)", () => {
  const mes = (m: string, facturacion: number, gastoConIva: number) =>
    calcularMes({ mes: m, facturacionCentimos: facturacion, citas: 1, comisionesCentimos: 0, gastos: [gasto({ fecha: `${m}-05`, importeCentimos: gastoConIva })] });

  it("siempre da los 4 trimestres; en 2026, del 1T al 3T son anteriores a Financiero", () => {
    const t = ivaPorTrimestre([mes("2026-10", 121000, 12100), mes("2026-11", 242000, 0), mes("2026-12", 0, 0)], 2026);
    expect(t.map((x) => x.trimestre)).toEqual([1, 2, 3, 4]);
    expect(t.map((x) => x.antesDeFinanciero)).toEqual([true, true, true, false]);
    expect(t[0]).toMatchObject({ meses: ["2026-01", "2026-02", "2026-03"], mesesConDatos: [], aPagarCentimos: 0 });
    expect(t[3].mesesConDatos).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(t[3].cobradoCentimos).toBe(21000 + 42000);
    expect(t[3].gastosCentimos).toBe(2100);
    expect(t[3].aPagarCentimos).toBe(63000 - 2100);
    expect(t[3].plazo).toBe("del 1 al 30 de enero de 2027");
  });

  it("un año completo reparte cada mes en su trimestre, con su plazo", () => {
    const anual = Array.from({ length: 12 }, (_, i) => mes(`2027-${String(i + 1).padStart(2, "0")}`, 121000, 0));
    const t = ivaPorTrimestre(anual, 2027);
    expect(t.every((x) => !x.antesDeFinanciero && x.mesesConDatos.length === 3)).toBe(true);
    expect(t[0].aPagarCentimos).toBe(3 * 21000);
    expect(t[0].plazo).toBe("del 1 al 20 de abril de 2027");
    expect(t[2].plazo).toBe("del 1 al 20 de octubre de 2027");
  });

  it("si los gastos llevan más IVA que lo cobrado, sale negativo (a compensar)", () => {
    expect(ivaPorTrimestre([mes("2027-01", 0, 121000)], 2027)[0].aPagarCentimos).toBe(-21000);
  });

  it("reconoce los pagos de impuestos y seguros como gastos sin IVA", () => {
    expect(pareceGastoSinIva("IVA 2TRI, 115/111")).toBe(true);
    expect(pareceGastoSinIva("Seguridad Social")).toBe(true);
    expect(pareceGastoSinIva("Seguro local")).toBe(true);
    expect(pareceGastoSinIva("Alquiler local")).toBe(false);
    expect(pareceGastoSinIva("Electricidad")).toBe(false);
  });
});

describe("trimestresDelAnio (pestaña Gastos)", () => {
  it("2026 solo tiene el 4T (Financiero empieza en octubre)", () => {
    expect(trimestresDelAnio(2026)).toEqual([{ trimestre: 4, meses: ["2026-10", "2026-11", "2026-12"] }]);
  });
  it("2027 tiene los 4 trimestres con 3 meses cada uno", () => {
    const t = trimestresDelAnio(2027);
    expect(t.map((x) => x.trimestre)).toEqual([1, 2, 3, 4]);
    expect(t[1].meses).toEqual(["2027-04", "2027-05", "2027-06"]);
  });
});

describe("facturación por forma de pago (cabecera de los trimestres)", () => {
  it("reparte la facturación de cada sede y mes por forma de pago, con los mixtos repartidos", () => {
    const datos = construirDatosFinanciero({
      sedeId: "lc",
      mes: "2026-11",
      citas: [
        cita({ ingresoRealCentimos: 3000, metodoPago: "tarjeta" }),
        cita({ ingresoRealCentimos: 2000, metodoPago: "efectivo" }),
        cita({ ingresoRealCentimos: 1500, metodoPago: "bizum" }),
        cita({
          ingresoRealCentimos: 2500,
          metodoPago: "mixto",
          pagos: [
            { metodo: "efectivo", importeCentimos: 1000 },
            { metodo: "tarjeta", importeCentimos: 1500 },
          ],
        }),
        cita({ sedeId: "lm", ingresoRealCentimos: 9999, metodoPago: "tarjeta" }), // otra sede: no cuenta
      ],
      gastos: [],
      tramos: TRAMOS,
      porcentajeProductos: 0,
      gastosDisponibles: true,
    });
    const f = datos.actual.facturacionPorForma;
    expect(f.tarjeta).toBe(4500);
    expect(f.efectivo).toBe(3000);
    expect(f.bizum).toBe(1500);
    expect(Object.values(f).reduce((a, b) => a + b, 0)).toBe(datos.actual.facturacionCentimos);
    // El IVA se sigue calculando sobre TODA la facturación (efectivo incluido)
    expect(datos.actual.ivaCobradoCentimos).toBe(ivaIncluidoCentimos(9000));
  });
});

describe("ivaCobradoPorForma (IVA de cada forma de pago, informativo)", () => {
  const formas = (p: Partial<Record<string, number>>) => ({ efectivo: 0, tarjeta: 0, bizum: 0, bono: 0, otro: 0, sin_indicar: 0, ...p });

  it("reparte el IVA total en proporción a lo facturado con cada forma, y suma exactamente el total", () => {
    const porForma = formas({ tarjeta: 878200, bizum: 182200, efectivo: 512400 });
    const total = ivaIncluidoCentimos(1572800); // 2.729,65 €
    const r = ivaCobradoPorForma(porForma, total);
    expect(r.tarjeta).toBe(ivaIncluidoCentimos(878200));
    expect(r.efectivo).toBeGreaterThan(0); // el efectivo también lleva su IVA
    expect(r.tarjeta + r.bizum + r.efectivo).toBe(total);
  });

  it("el céntimo de redondeo va a la forma con más facturación", () => {
    const r = ivaCobradoPorForma(formas({ tarjeta: 1, bizum: 1, efectivo: 1 }), 100);
    expect(r.tarjeta + r.bizum + r.efectivo).toBe(100);
  });

  it("sin facturación, todo a cero", () => {
    expect(Object.values(ivaCobradoPorForma(formas({}), 0)).every((v) => v === 0)).toBe(true);
  });
});
