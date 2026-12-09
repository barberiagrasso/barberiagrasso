import { describe, expect, it } from "vitest";
import { citasConForma, repartoCita, resumirFormasPago, type CitaCobrada } from "./formasPago";

function cita(p: Partial<CitaCobrada>): CitaCobrada {
  return {
    id: "c",
    fecha: "2026-11-19",
    hora: "20:30",
    cliente: "Cliente",
    barbero: "Lucas",
    metodoPago: "tarjeta",
    totalCentimos: 2380,
    pagos: [],
    ...p,
  };
}

describe("repartoCita", () => {
  it("un pago normal es una sola parte con el total", () => {
    expect(repartoCita(cita({ metodoPago: "bizum" }))).toEqual([{ forma: "bizum", importeCentimos: 2380 }]);
  });

  it("un mixto se reparte con los importes guardados de cada método", () => {
    const partes = repartoCita(
      cita({ metodoPago: "mixto", pagos: [{ metodo: "efectivo", importeCentimos: 1500 }, { metodo: "tarjeta", importeCentimos: 880 }] }),
    );
    expect(partes).toEqual([
      { forma: "efectivo", importeCentimos: 1500 },
      { forma: "tarjeta", importeCentimos: 880 },
    ]);
  });

  it("sin forma de pago (citas antiguas) va a «Sin indicar»; un método desconocido, a «Otro»", () => {
    expect(repartoCita(cita({ metodoPago: null }))[0].forma).toBe("sin_indicar");
    expect(repartoCita(cita({ metodoPago: "cheque" }))[0].forma).toBe("otro");
  });

  it("un mixto sin reparto guardado no pierde el dinero: va entero a «Sin indicar»", () => {
    expect(repartoCita(cita({ metodoPago: "mixto", pagos: [] }))).toEqual([{ forma: "sin_indicar", importeCentimos: 2380 }]);
  });
});

describe("resumirFormasPago", () => {
  const citas = [
    cita({ id: "1", fecha: "2026-11-18", metodoPago: "tarjeta", totalCentimos: 2000 }),
    cita({ id: "2", fecha: "2026-11-18", metodoPago: "efectivo", totalCentimos: 1500 }),
    cita({ id: "3", fecha: "2026-11-19", metodoPago: "tarjeta", totalCentimos: 3000 }),
    cita({
      id: "4",
      fecha: "2026-11-19",
      metodoPago: "mixto",
      totalCentimos: 2500,
      pagos: [
        { metodo: "efectivo", importeCentimos: 1000 },
        { metodo: "bizum", importeCentimos: 1500 },
      ],
    }),
  ];
  const r = resumirFormasPago(citas);
  const de = (forma: string) => r.porForma.find((f) => f.forma === forma)!;

  it("suma importes y cuenta citas por forma de pago (un mixto cuenta en cada una de las suyas)", () => {
    expect(r.totalCentimos).toBe(9000);
    expect(r.totalCitas).toBe(4);
    expect(r.citasMixtas).toBe(1);
    expect(de("tarjeta")).toMatchObject({ importeCentimos: 5000, citas: 2 });
    expect(de("efectivo")).toMatchObject({ importeCentimos: 2500, citas: 2 });
    expect(de("bizum")).toMatchObject({ importeCentimos: 1500, citas: 1 });
    expect(de("bono")).toMatchObject({ importeCentimos: 0, citas: 0 });
  });

  it("calcula el % de cada forma sobre el total cobrado", () => {
    expect(de("tarjeta").porcentaje).toBe(55.6);
    expect(de("efectivo").porcentaje).toBe(27.8);
    expect(r.porForma.reduce((a, f) => a + f.importeCentimos, 0)).toBe(r.totalCentimos);
  });

  it("da una fila por día, para cuadrar la caja", () => {
    expect(r.porDia.map((d) => d.fecha)).toEqual(["2026-11-18", "2026-11-19"]);
    expect(r.porDia[0].porForma.efectivo).toBe(1500);
    expect(r.porDia[1].porForma.efectivo).toBe(1000);
    expect(r.porDia[1].totalCentimos).toBe(5500);
  });

  it("sin citas, todo a cero y sin días", () => {
    const vacio = resumirFormasPago([]);
    expect(vacio.totalCentimos).toBe(0);
    expect(vacio.porDia).toEqual([]);
    expect(vacio.porForma.every((f) => f.porcentaje === 0)).toBe(true);
  });
});

describe("citasConForma (el filtro)", () => {
  it("devuelve las citas que usaron esa forma, con el importe de esa parte, más recientes primero", () => {
    const lista = citasConForma(
      [
        cita({ id: "a", fecha: "2026-11-18", metodoPago: "efectivo", totalCentimos: 1500 }),
        cita({ id: "b", fecha: "2026-11-19", metodoPago: "tarjeta" }),
        cita({
          id: "c",
          fecha: "2026-11-19",
          hora: "21:00",
          metodoPago: "mixto",
          totalCentimos: 2500,
          pagos: [
            { metodo: "efectivo", importeCentimos: 1000 },
            { metodo: "tarjeta", importeCentimos: 1500 },
          ],
        }),
      ],
      "efectivo",
    );
    expect(lista.map((c) => c.id)).toEqual(["c", "a"]);
    expect(lista[0]).toMatchObject({ importeFormaCentimos: 1000, mixta: true });
    expect(lista[1]).toMatchObject({ importeFormaCentimos: 1500, mixta: false });
  });
});
