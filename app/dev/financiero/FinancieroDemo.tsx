"use client";

// Vista de PRUEBA de la pestaña Financiero con datos INVENTADOS, para ver
// y ajustar la pantalla en local sin base de datos (solo existe con
// `npm run dev`, ver page.tsx). Usa exactamente el mismo componente y los
// mismos cálculos (lib/financiero.ts) que el panel real; lo único que
// cambia es la "fuente": citas y gastos generados en memoria.

import FinancieroClient, { type FuenteFinanciero, type NuevoGasto } from "@/app/admin/(protected)/financiero/FinancieroClient";
import { MES_INICIO_FINANCIERO, construirDatosFinanciero, type CategoriaGasto, type CitaFinanciero, type GastoFinanciero } from "@/lib/financiero";
import { mesActualStr } from "@/lib/comisiones";
import type { TramoComision } from "@/lib/comisiones";

const SEDES = [
  { id: "demo-ciudades", nombre: "Las Ciudades" },
  { id: "demo-molinos", nombre: "Los Molinos" },
];

// Tramos de ejemplo (los reales se configuran en la pestaña Comisiones).
const TRAMOS: TramoComision[] = [
  { desdeCentimos: 0, hastaCentimos: 330000, porcentaje: 38 },
  { desdeCentimos: 330000, hastaCentimos: 400000, porcentaje: 40 },
  { desdeCentimos: 400000, hastaCentimos: 450000, porcentaje: 42 },
  { desdeCentimos: 450000, hastaCentimos: null, porcentaje: 45 },
];
const PORCENTAJE_PRODUCTOS = 10;

// Barberos inventados: [id, nombre, sede, citas al mes aprox.]
const BARBEROS: [string, string, string, number][] = [
  ["b1", "Mateo", "demo-ciudades", 115],
  ["b2", "Hugo", "demo-ciudades", 100],
  ["b3", "Leo", "demo-ciudades", 90],
  ["b4", "Bruno", "demo-ciudades", 80],
  ["b5", "Dani", "demo-molinos", 120],
  ["b6", "Iker", "demo-molinos", 105],
  ["b7", "Marco", "demo-molinos", 95],
];
const PRECIOS = [1500, 1800, 2000, 2200, 2500, 3000, 3500];

// Generador pseudoaleatorio con semilla: los mismos datos en cada recarga.
function aleatorio(semilla: number) {
  let s = semilla;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generarCitas(): CitaFinanciero[] {
  const hoy = new Date();
  const mesHoy = mesActualStr(hoy);
  const anio = hoy.getFullYear();
  const azar = aleatorio(2026);
  const citas: CitaFinanciero[] = [];
  // Desde diciembre del año anterior (para comparar enero) hasta hoy.
  const meses = [`${anio - 1}-12`, ...Array.from({ length: hoy.getMonth() + 1 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`)];
  for (const mes of meses) {
    const fraccion = mes === mesHoy ? hoy.getDate() / 30 : 1;
    for (const [id, nombre, sede, porMes] of BARBEROS) {
      const n = Math.round(porMes * (0.85 + azar() * 0.3) * fraccion);
      for (let i = 0; i < n; i++) {
        const precio = PRECIOS[Math.floor(azar() * PRECIOS.length)];
        const productos = azar() < 0.15 ? 1200 + Math.floor(azar() * 3) * 400 : 0;
        // Leo hace algún sábado en Los Molinos: su tramo sale de las dos sedes.
        const sedeId = id === "b3" && azar() < 0.15 ? "demo-molinos" : sede;
        // Forma de pago inventada: 52 % tarjeta, 30 % efectivo, 13 % Bizum, 5 % mixto.
        const r = azar();
        const total = precio + productos;
        const metodoPago = r < 0.52 ? "tarjeta" : r < 0.82 ? "efectivo" : r < 0.95 ? "bizum" : "mixto";
        const efectivoMixto = Math.round(total * 0.6);
        citas.push({
          mes,
          sedeId,
          profesionalId: id,
          nombreProfesional: nombre,
          ingresoRealCentimos: total,
          comisionableCentimos: precio,
          productosCentimos: productos,
          metodoPago,
          pagos:
            metodoPago === "mixto"
              ? [
                  { metodo: "efectivo", importeCentimos: efectivoMixto },
                  { metodo: "tarjeta", importeCentimos: total - efectivoMixto },
                ]
              : [],
        });
      }
    }
  }
  return citas;
}

interface GastoDemo extends GastoFinanciero {
  sedeId: string;
  quitado: boolean;
}

// Gastos inventados apuntados mes a mes, como se haría a mano: los fijos
// se repiten cada mes con importes parecidos; el mes en curso, a medias.
function generarGastos(): GastoDemo[] {
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const mesHoy = mesActualStr(hoy);
  const azar = aleatorio(7);
  const gastos: GastoDemo[] = [];
  // Los gastos se apuntan en Financiero desde octubre de 2026.
  const meses = Array.from({ length: hoy.getMonth() + 1 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`).filter((m) => m >= MES_INICIO_FINANCIERO);
  const plantilla: [string, CategoriaGasto, number, number, boolean][] = [
    // [concepto, categoría, euros aprox., día, con IVA]
    ["Alquiler local", "fijo", 1224, 1, true],
    ["Electricidad", "fijo", 175, 3, true],
    ["Agua Canal Isabel", "fijo", 55, 5, true],
    ["Gestoría", "otro", 152, 1, true],
    ["Seguro local", "otro", 45, 1, false],
    ["Booksy", "suscripcion", 50, 2, true],
    ["Orange", "suscripcion", 133, 2, true],
    ["Productos (champú, cera)", "producto", 260, 10, true],
    ["Café, agua, Makro", "producto", 120, 15, true],
  ];
  for (const sede of SEDES) {
    const factor = sede.id === "demo-molinos" ? 0.85 : 1;
    for (const mes of meses) {
      for (const [concepto, categoria, euros, dia, conIva] of plantilla) {
        // En el mes en curso solo están apuntados los que ya han llegado.
        if (mes === mesHoy && dia > hoy.getDate() - 3) continue;
        const variable = categoria === "producto" ? 0.6 + azar() * 0.8 : 0.95 + azar() * 0.1;
        gastos.push({
          id: `${sede.id}-${mes}-${concepto}`,
          sedeId: sede.id,
          fecha: `${mes}-${String(dia).padStart(2, "0")}`,
          concepto,
          categoria,
          importeCentimos: Math.round(euros * factor * variable) * 100,
          notas: null,
          conIva,
          quitado: false,
        });
      }
    }
  }
  return gastos;
}

const CITAS = generarCitas();
const GASTOS = generarGastos();

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

const fuenteDemo: FuenteFinanciero = {
  async cargar(sedeId, mes) {
    await esperar(200);
    return construirDatosFinanciero({
      sedeId,
      mes,
      citas: CITAS,
      gastos: GASTOS.filter((g) => g.sedeId === sedeId && !g.quitado),
      tramos: TRAMOS,
      porcentajeProductos: PORCENTAJE_PRODUCTOS,
      gastosDisponibles: true,
    });
  },
  async crearGasto(g: NuevoGasto) {
    await esperar(150);
    GASTOS.push({ ...g, id: crypto.randomUUID(), quitado: false });
  },
  async quitarGasto(id) {
    await esperar(150);
    const g = GASTOS.find((x) => x.id === id);
    if (g) g.quitado = true;
  },
};

export default function FinancieroDemo() {
  return (
    <div className="min-h-screen bg-stone-50">
      <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        <div className="mx-auto max-w-6xl">
          <strong>Vista de prueba</strong> · datos inventados · solo existe en este ordenador (<code>npm run dev</code>). Los gastos
          que añadas aquí se pierden al recargar.
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-1 text-xl font-bold text-stone-900">Financiero</h1>
        <p className="mb-4 text-sm text-stone-500">
          Lo que gana cada barbería cada mes. La facturación y las comisiones salen solas de las citas cobradas; solo los gastos se apuntan a mano, mes a mes.
        </p>
        <FinancieroClient sedes={SEDES} fuente={fuenteDemo} />
      </main>
    </div>
  );
}
