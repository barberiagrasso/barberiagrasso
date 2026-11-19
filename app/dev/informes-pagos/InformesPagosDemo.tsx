"use client";

// Vista de PRUEBA de Informes → "Formas de pago" con citas INVENTADAS,
// para verla en local sin base de datos (solo existe con `npm run dev`,
// ver page.tsx). Usa el mismo componente y los mismos cálculos
// (lib/formasPago.ts) que el panel real; solo cambia de dónde salen las citas.

import { useState } from "react";
import SeccionFormasPago, { type DatosFormasPago } from "@/app/admin/(protected)/informes/SeccionFormasPago";
import { resumirFormasPago, type CitaCobrada } from "@/lib/formasPago";

const SEDES = [
  { id: "demo-ciudades", nombre: "Las Ciudades" },
  { id: "demo-molinos", nombre: "Los Molinos" },
];
const BARBEROS: Record<string, string[]> = {
  "demo-ciudades": ["Mateo", "Hugo", "Leo", "Bruno"],
  "demo-molinos": ["Dani", "Iker", "Marco"],
};
const CLIENTES = ["Carlos R.", "Javier M.", "Álvaro P.", "Sergio L.", "Pablo G.", "Adrián T.", "Raúl S.", "Iván C.", "Diego F.", "Marcos V."];
const PRECIOS = [1500, 1800, 2000, 2380, 2500, 3000, 3500];

function aleatorio(semilla: number) {
  let s = semilla;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ~90 días de citas: 52 % tarjeta, 30 % efectivo, 12 % Bizum, 3 % mixto,
// 2 % bono, 1 % otro; y unas pocas antiguas sin forma de pago indicada.
function generarCitas(): (CitaCobrada & { sedeId: string })[] {
  const azar = aleatorio(303);
  const hoy = new Date();
  const citas: (CitaCobrada & { sedeId: string })[] = [];
  for (let d = 90; d >= 0; d--) {
    const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - d);
    if (dia.getDay() === 0) continue; // domingo cerrado
    for (const sede of SEDES) {
      const n = Math.round((sede.id === "demo-ciudades" ? 14 : 12) * (0.7 + azar() * 0.6));
      for (let i = 0; i < n; i++) {
        const total = PRECIOS[Math.floor(azar() * PRECIOS.length)] + (azar() < 0.12 ? 1200 : 0);
        const r = azar();
        let metodoPago: string | null;
        let pagos: { metodo: string; importeCentimos: number }[] = [];
        if (d > 80 && r < 0.05) metodoPago = null;
        else if (r < 0.52) metodoPago = "tarjeta";
        else if (r < 0.82) metodoPago = "efectivo";
        else if (r < 0.94) metodoPago = "bizum";
        else if (r < 0.97) {
          metodoPago = "mixto";
          const efectivo = Math.round(total * 0.6);
          pagos = [
            { metodo: "efectivo", importeCentimos: efectivo },
            { metodo: "tarjeta", importeCentimos: total - efectivo },
          ];
        } else if (r < 0.99) metodoPago = "bono";
        else metodoPago = "otro";
        const barberos = BARBEROS[sede.id];
        citas.push({
          id: `${sede.id}-${iso(dia)}-${i}`,
          sedeId: sede.id,
          fecha: iso(dia),
          hora: `${String(10 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
          cliente: CLIENTES[Math.floor(azar() * CLIENTES.length)],
          barbero: barberos[Math.floor(azar() * barberos.length)],
          metodoPago,
          totalCentimos: total,
          pagos,
        });
      }
    }
  }
  return citas;
}

const CITAS = generarCitas();

async function cargarDemo({ sedeId, desde, hasta }: { sedeId: string; desde: string; hasta: string }): Promise<DatosFormasPago> {
  await new Promise((r) => setTimeout(r, 200));
  const citas = CITAS.filter((c) => (sedeId === "todas" || c.sedeId === sedeId) && c.fecha >= desde && c.fecha <= hasta);
  return { resumen: resumirFormasPago(citas), citas };
}

const ATAJOS: { etiqueta: string; calcular: () => [string, string] }[] = [
  { etiqueta: "Hoy", calcular: () => [iso(new Date()), iso(new Date())] },
  {
    etiqueta: "7 días",
    calcular: () => {
      const h = new Date();
      return [iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 6)), iso(h)];
    },
  },
  {
    etiqueta: "Este mes",
    calcular: () => {
      const h = new Date();
      return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(h)];
    },
  },
  {
    etiqueta: "Mes pasado",
    calcular: () => {
      const h = new Date();
      return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
    },
  },
];

const BOTON = "rounded-lg border px-3 py-1.5 text-sm ";
const ACTIVO = "border-brand-yellow bg-brand-yellow text-brand-yellow-ink";
const INACTIVO = "border-stone-300 bg-white text-stone-700 hover:border-stone-400";

export default function InformesPagosDemo() {
  const [sedeId, setSedeId] = useState("todas");
  const [rango, setRango] = useState<[string, string]>(ATAJOS[2].calcular());
  const [atajo, setAtajo] = useState("Este mes");

  return (
    <div className="min-h-screen bg-stone-50">
      <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        <div className="mx-auto max-w-6xl">
          <strong>Vista de prueba</strong> · citas inventadas · solo existe en este ordenador (<code>npm run dev</code>).
        </div>
      </div>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div>
          <h1 className="mb-1 text-xl font-bold text-stone-900">Informes · Formas de pago</h1>
          <p className="text-sm text-stone-500">Cuánto se cobró con cada forma de pago y en cuántas citas.</p>
        </div>
        <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-xs uppercase tracking-wider text-stone-500">Sede</span>
            {[{ id: "todas", nombre: "Todas" }, ...SEDES].map((s) => (
              <button key={s.id} onClick={() => setSedeId(s.id)} className={BOTON + (sedeId === s.id ? ACTIVO : INACTIVO)}>
                {s.nombre}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-xs uppercase tracking-wider text-stone-500">Rango</span>
            {ATAJOS.map((a) => (
              <button
                key={a.etiqueta}
                onClick={() => {
                  setRango(a.calcular());
                  setAtajo(a.etiqueta);
                }}
                className={BOTON + (atajo === a.etiqueta ? ACTIVO : INACTIVO)}
              >
                {a.etiqueta}
              </button>
            ))}
            <span className="text-xs text-stone-400">
              {rango[0]} → {rango[1]}
            </span>
          </div>
        </div>
        <SeccionFormasPago sedeId={sedeId} desde={rango[0]} hasta={rango[1]} cargar={cargarDemo} />
      </main>
    </div>
  );
}
