"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { euros } from "@/lib/formato";
import { etiquetaMes, mesActualStr, sumarMeses } from "@/lib/comisiones";
import {
  CATEGORIAS_GASTO,
  MES_INICIO_FINANCIERO,
  aniosFinanciero,
  etiquetaCategoria,
  gastosDelMes,
  mesesDelAnio,
  pareceGastoSinIva,
  type CategoriaGasto,
  type ConceptoUsado,
  type DatosFinanciero,
  type GastoFinanciero,
} from "@/lib/financiero";
import { TarjetaGrafica, TarjetaKPI, Cargando } from "../informes/ui";
import BeneficioNeto from "./BeneficioNeto";

// ---------------------------------------------------------------------------
// De dónde salen los datos. En el panel real, de la API; en la vista de
// prueba local (app/dev/financiero) se enchufan datos inventados en
// memoria, con la misma pantalla.
// ---------------------------------------------------------------------------

export interface NuevoGasto {
  sedeId: string;
  fecha: string; // "YYYY-MM-DD"
  concepto: string;
  categoria: CategoriaGasto;
  importeCentimos: number;
  notas: string | null;
  conIva: boolean;
}

export interface FuenteFinanciero {
  cargar(sedeId: string, mes: string): Promise<DatosFinanciero>;
  crearGasto(gasto: NuevoGasto): Promise<void>;
  quitarGasto(id: string): Promise<void>;
}

async function pedir(url: string, init?: RequestInit) {
  const res = await fetch(url, { cache: "no-store", ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Ha pasado algo inesperado. Inténtalo de nuevo.");
  return json;
}

const fuenteApi: FuenteFinanciero = {
  cargar: (sedeId, mes) => pedir(`/api/admin/financiero?${new URLSearchParams({ sedeId, mes })}`),
  crearGasto: async (gasto) => {
    await pedir("/api/admin/financiero/gastos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(gasto),
    });
  },
  quitarGasto: async (id) => {
    await pedir(`/api/admin/financiero/gastos/${id}`, { method: "DELETE" });
  },
};

// ---------------------------------------------------------------------------

const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

const BOTON = "rounded-lg border px-3 py-1.5 text-sm ";
const BOTON_ACTIVO = "border-brand-yellow bg-brand-yellow text-brand-yellow-ink";
const BOTON_INACTIVO = "border-stone-300 bg-white text-stone-700 hover:border-stone-400";
const CAMPO = "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900";

function conSigno(centimos: number): string {
  return centimos > 0 ? `+${euros(centimos)}` : euros(centimos);
}

/** "1.234,56" / "1234,5" / "1234.56" / "1.234" → céntimos. null si no es un importe válido. */
function parsearEuros(texto: string): number | null {
  const limpio = texto.trim().replace(/[\s€]/g, "");
  if (!limpio) return null;
  let normal = limpio;
  if (limpio.includes(",")) normal = limpio.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) normal = limpio.replace(/\./g, "");
  const n = Number(normal);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

function hoyStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function ultimoDiaDelMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`;
}

/** "2026-11-05" → "5/11/2026" */
function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  return `${d}/${m}/${a}`;
}

// ---------------------------------------------------------------------------

export default function FinancieroClient({
  sedes,
  fuente = fuenteApi,
}: {
  sedes: { id: string; nombre: string }[];
  fuente?: FuenteFinanciero;
}) {
  const [sedeId, setSedeId] = useState(sedes[0]?.id ?? "");
  const [mes, setMes] = useState(() => {
    const actual = mesActualStr();
    return actual < MES_INICIO_FINANCIERO ? MES_INICIO_FINANCIERO : actual;
  });
  const [datos, setDatos] = useState<DatosFinanciero | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [vista, setVista] = useState<"mes" | "beneficio">("mes");

  useEffect(() => {
    if (!sedeId || vista !== "mes") return;
    let cancelado = false;
    setCargando(true);
    setError(null);
    fuente
      .cargar(sedeId, mes)
      .then((d) => {
        if (!cancelado) setDatos(d);
      })
      .catch((e: Error) => {
        if (!cancelado) setError(e.message);
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [fuente, sedeId, mes, recarga, vista]);

  const recargar = () => setRecarga((n) => n + 1);
  const nombreSede = sedes.find((s) => s.id === sedeId)?.nombre ?? "";
  const mesActual = mesActualStr();
  // Los datos en pantalla son de la sede y el mes elegidos (no los de la
  // petición anterior mientras carga la nueva).
  const vigentes = datos && datos.sedeId === sedeId && datos.mes === mes ? datos : null;

  if (sedes.length === 0) {
    return <p className="text-sm text-stone-500">No hay ninguna sede dada de alta todavía.</p>;
  }

  return (
    <div className="space-y-5">
      {/* --- Pestañas: resumen del mes / beneficio neto --- */}
      <div className="flex gap-1 border-b border-stone-200">
        {(
          [
            ["mes", "Resumen del mes"],
            ["beneficio", "Beneficio Neto ★"],
          ] as const
        ).map(([valor, texto]) => (
          <button
            key={valor}
            onClick={() => setVista(valor)}
            className={
              "-mb-px border-b-2 px-4 py-2 text-sm " +
              (vista === valor ? "border-brand-yellow font-semibold text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800")
            }
          >
            {texto}
          </button>
        ))}
      </div>

      {/* --- Barbería y mes --- */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-mono text-xs uppercase tracking-wider text-stone-500">Barbería</span>
          {sedes.map((s) => (
            <button key={s.id} onClick={() => setSedeId(s.id)} className={BOTON + (s.id === sedeId ? BOTON_ACTIVO : BOTON_INACTIVO)}>
              {s.nombre}
            </button>
          ))}
        </div>
        <div className={"flex items-center gap-1 " + (vista === "mes" ? "" : "hidden")}>
          <button
            onClick={() => setMes((m) => sumarMeses(m, -1))}
            disabled={mes <= MES_INICIO_FINANCIERO}
            className={BOTON + BOTON_INACTIVO + " disabled:opacity-30"}
            aria-label="Mes anterior"
          >
            ◀
          </button>
          <span className="min-w-36 text-center text-sm font-semibold text-stone-900">{etiquetaMes(mes)}</span>
          <button
            onClick={() => setMes((m) => sumarMeses(m, 1))}
            disabled={mes >= mesActual}
            className={BOTON + BOTON_INACTIVO + " disabled:opacity-30"}
            aria-label="Mes siguiente"
          >
            ▶
          </button>
        </div>
      </div>

      {vista === "beneficio" && <BeneficioNeto key={sedeId} sedeId={sedeId} nombreSede={nombreSede} fuente={fuente} />}

      {vista === "mes" && error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {vista === "mes" && !vigentes && cargando && <Cargando />}

      {vista === "mes" && vigentes && (
        <div className={"space-y-5 transition-opacity " + (cargando ? "opacity-60" : "")}>
          {!vigentes.gastosDisponibles && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              Los gastos todavía no están activos en la base de datos (falta ejecutar <code>supabase/anadir-financiero.sql</code>).
              Mientras tanto, el resultado solo descuenta IVA y comisiones.
            </p>
          )}
          <Resultado datos={vigentes} nombreSede={nombreSede} />
          <GastosPorMes key={`${sedeId}-${mes}`} datos={vigentes} sedeId={sedeId} fuente={fuente} onCambio={recargar} />
          <TablaBarberos datos={vigentes} />
          <GraficoAnual datos={vigentes} mesActual={mesActual} onElegirMes={setMes} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Resultado del mes + desglose
// ---------------------------------------------------------------------------

function Resultado({ datos, nombreSede }: { datos: DatosFinanciero; nombreSede: string }) {
  const a = datos.actual;
  const diferencia = a.resultadoCentimos - datos.anterior.resultadoCentimos;
  const margen = a.facturacionCentimos > 0 ? Math.round((a.resultadoCentimos / a.facturacionCentimos) * 1000) / 10 : null;
  const positivo = a.resultadoCentimos >= 0;
  const nombreMesAnterior = etiquetaMes(datos.anterior.mes).split(" ")[0].toLowerCase();
  const sinGastos = datos.gastosDisponibles && a.gastosCentimos === 0 && a.facturacionCentimos > 0;
  // El primer mes de Financiero no tiene un mes anterior con el que compararse.
  const hayAnterior = datos.anterior.mes >= MES_INICIO_FINANCIERO;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-5">
        <div
          className={
            "flex flex-col justify-between rounded-lg border p-5 md:col-span-2 " +
            (positivo ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50")
          }
        >
          <div className="font-mono text-xs uppercase tracking-wider text-stone-500">
            Resultado · {nombreSede} · {etiquetaMes(datos.mes)}
          </div>
          <div className={"my-3 text-4xl font-bold " + (positivo ? "text-emerald-700" : "text-red-700")}>{euros(a.resultadoCentimos)}</div>
          <div className="space-y-0.5 text-sm">
            {hayAnterior ? (
              <div className={diferencia >= 0 ? "text-emerald-700" : "text-red-700"}>
                {diferencia >= 0 ? "▲" : "▼"} {conSigno(diferencia)} vs {nombreMesAnterior}
              </div>
            ) : (
              <div className="text-stone-500">Primer mes en Financiero</div>
            )}
            {margen !== null && <div className="text-stone-500">Se queda el {margen.toLocaleString("es-ES")} % de lo facturado</div>}
          </div>
        </div>

        <div className="rounded-lg border border-stone-200 bg-white p-5 md:col-span-3">
          <div className="mb-2 font-mono text-xs uppercase tracking-wider text-stone-500">De dónde sale</div>
          <Linea etiqueta="Facturación" valor={a.facturacionCentimos} detalle={`${a.citas} citas cobradas`} />
          <Linea
            etiqueta="IVA a Hacienda"
            valor={-a.ivaCentimos}
            detalle={`cobrado ${euros(a.ivaCobradoCentimos)} − de gastos ${euros(a.ivaGastosCentimos)}`}
          />
          <Linea etiqueta="Comisiones de los barberos" valor={-a.comisionesCentimos} />
          <Linea etiqueta="Gastos del mes" valor={-a.gastosCentimos} detalle={`${datos.gastos.length} apuntados`} />
          {CATEGORIAS_GASTO.filter((c) => a.gastosPorCategoria[c.valor] > 0).map((c) => (
            <div key={c.valor} className="flex items-baseline justify-between py-0.5 pl-5 text-xs text-stone-500">
              <span>{c.etiqueta}</span>
              <span>{euros(a.gastosPorCategoria[c.valor])}</span>
            </div>
          ))}
          <div className="mt-2 flex items-baseline justify-between border-t-2 border-stone-200 pt-2">
            <span className="font-bold text-stone-900">= Resultado</span>
            <span className={"text-lg font-bold " + (positivo ? "text-emerald-700" : "text-red-700")}>{euros(a.resultadoCentimos)}</span>
          </div>
          {sinGastos && (
            <p className="mt-2 text-xs text-amber-700">⚠ Aún no hay gastos apuntados en {etiquetaMes(datos.mes).toLowerCase()}: el resultado sale más alto de lo real.</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <TarjetaKPI
          etiqueta="Ticket medio"
          valor={euros(a.citas > 0 ? Math.round(a.facturacionCentimos / a.citas) : 0)}
          subtitulo="lo que deja cada cita, de media"
        />
        <TarjetaKPI
          etiqueta="Citas cobradas"
          valor={a.citas.toLocaleString("es-ES")}
          subtitulo={hayAnterior ? `${datos.anterior.citas.toLocaleString("es-ES")} en ${nombreMesAnterior}` : "primer mes"}
        />
        <div className="col-span-2 md:col-span-1">
          <TarjetaKPI
            etiqueta="Facturación"
            valor={euros(a.facturacionCentimos)}
            subtitulo={
              hayAnterior ? `${conSigno(a.facturacionCentimos - datos.anterior.facturacionCentimos)} vs ${nombreMesAnterior}` : "primer mes"
            }
            colorSubtitulo={!hayAnterior ? "neutro" : a.facturacionCentimos >= datos.anterior.facturacionCentimos ? "verde" : "rojo"}
          />
        </div>
      </div>
    </div>
  );
}

function Linea({ etiqueta, valor, detalle }: { etiqueta: string; valor: number; detalle?: ReactNode }) {
  const resta = valor < 0 || (valor === 0 && etiqueta !== "Facturación");
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-stone-100 py-1.5 text-sm">
      <span className="text-stone-700">
        {resta ? "− " : ""}
        {etiqueta}
        {detalle && <span className="ml-2 text-xs text-stone-400">{detalle}</span>}
      </span>
      <span className={"whitespace-nowrap font-medium " + (valor < 0 ? "text-red-600" : "text-stone-900")}>{euros(valor)}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Gastos del mes
// ---------------------------------------------------------------------------

function GastosPorMes({
  datos,
  sedeId,
  fuente,
  onCambio,
}: {
  datos: DatosFinanciero;
  sedeId: string;
  fuente: FuenteFinanciero;
  onCambio: () => void;
}) {
  // Se abre el año y el mes elegidos arriba (el componente se vuelve a
  // montar al cambiar de mes o de barbería, ver la `key` donde se usa).
  const anios = aniosFinanciero(new Date().getFullYear());
  const [anio, setAnio] = useState(Number(datos.mes.slice(0, 4)));
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set([datos.mes]));
  const [formMes, setFormMes] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const meses = mesesDelAnio(anio);
  const totalAnio = datos.gastosSede.filter((g) => g.fecha.startsWith(`${anio}-`)).reduce((acc, g) => acc + g.importeCentimos, 0);

  const alternar = (m: string) =>
    setAbiertos((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(m)) nuevo.delete(m);
      else nuevo.add(m);
      return nuevo;
    });

  const agregar = (m: string) => {
    setAbiertos((prev) => new Set(prev).add(m));
    setFormMes((actual) => (actual === m ? null : m));
  };

  const quitar = async (g: GastoFinanciero) => {
    if (!window.confirm(`¿Quitar «${g.concepto}» (${euros(g.importeCentimos)}) de ${etiquetaMes(g.fecha.slice(0, 7)).toLowerCase()}?`)) return;
    setError(null);
    try {
      await fuente.quitarGasto(g.id);
      onCambio();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="mr-1 font-mono text-xs font-semibold uppercase tracking-wider text-stone-700">Gastos</h3>
          {anios.map((a) => (
            <button key={a} onClick={() => setAnio(a)} className={BOTON + (a === anio ? BOTON_ACTIVO : BOTON_INACTIVO)}>
              {a}
            </button>
          ))}
        </div>
        <span className="text-sm text-stone-500">
          Total {anio}: <span className="font-semibold text-red-600">{euros(totalAnio)}</span>
        </span>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {meses.map((m) => {
        const { gastos, totalCentimos } = gastosDelMes(datos.gastosSede, m);
        const abierto = abiertos.has(m);
        return (
          <div key={m} className={"rounded-lg border bg-white " + (m === datos.mes ? "border-brand-yellow" : "border-stone-200")}>
            <div className="flex flex-wrap items-center justify-between gap-2 p-4">
              <button onClick={() => alternar(m)} className="flex items-baseline gap-3 text-left" aria-expanded={abierto}>
                <span className="w-3 text-xs text-stone-400">{abierto ? "▾" : "▸"}</span>
                <span className="font-mono text-sm font-semibold uppercase tracking-wider text-stone-800">{etiquetaMes(m)}</span>
                <span className="text-xs text-stone-400">
                  {gastos.length} {gastos.length === 1 ? "gasto" : "gastos"}
                </span>
              </button>
              <div className="flex items-center gap-3">
                <span className={"font-semibold " + (totalCentimos > 0 ? "text-red-600" : "text-stone-300")}>{euros(totalCentimos)}</span>
                <button
                  onClick={() => agregar(m)}
                  disabled={!datos.gastosDisponibles}
                  className="rounded-lg border border-brand-yellow bg-white px-3 py-1.5 text-sm font-semibold text-stone-800 hover:bg-brand-yellow disabled:opacity-40"
                >
                  {formMes === m ? "Cerrar" : "+ Agregar"}
                </button>
              </div>
            </div>

            {abierto && (
              <div className="border-t border-stone-200">
                {formMes === m && (
                  <FormGasto
                    sedeId={sedeId}
                    mes={m}
                    sugerencias={datos.conceptosUsados}
                    onGuardar={async (g) => {
                      await fuente.crearGasto(g);
                      onCambio();
                    }}
                  />
                )}
                {gastos.length === 0 ? (
                  <p className="p-5 text-center text-sm text-stone-400">
                    Aún no hay gastos apuntados en {etiquetaMes(m).toLowerCase()}. Pulsa «+ Agregar» para apuntar el primero.
                  </p>
                ) : (
                  <TablaGastos gastos={gastos} onQuitar={quitar} />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TablaGastos({ gastos, onQuitar }: { gastos: GastoFinanciero[]; onQuitar: (g: GastoFinanciero) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-stone-200 bg-stone-50 text-left font-mono text-[11px] uppercase tracking-wider text-stone-500">
            <th className="px-4 py-2">Fecha</th>
            <th className="px-4 py-2">Concepto</th>
            <th className="px-4 py-2">Categoría</th>
            <th className="px-4 py-2 text-right">Importe</th>
            <th className="px-4 py-2">Notas</th>
            <th className="w-8 px-2 py-2" />
          </tr>
        </thead>
        <tbody className="text-stone-700">
          {gastos.map((g) => (
            <tr key={g.id} className="border-b border-stone-100 last:border-0 hover:bg-stone-50">
              <td className="whitespace-nowrap px-4 py-2 text-stone-500">{fechaCorta(g.fecha)}</td>
              <td className="px-4 py-2 font-medium text-stone-900">{g.concepto}</td>
              <td className="px-4 py-2">
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">{etiquetaCategoria(g.categoria)}</span>
                {!g.conIva && <span className="ml-1.5 text-[11px] text-stone-400">sin IVA</span>}
              </td>
              <td className="whitespace-nowrap px-4 py-2 text-right font-semibold text-red-600">{euros(g.importeCentimos)}</td>
              <td className="px-4 py-2 text-stone-500">{g.notas || "—"}</td>
              <td className="px-2 py-2 text-right">
                <button onClick={() => onQuitar(g)} className="px-1 text-stone-400 hover:text-red-600" aria-label={`Quitar ${g.concepto}`} title="Quitar">
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FormGasto({
  sedeId,
  mes,
  sugerencias,
  onGuardar,
}: {
  sedeId: string;
  mes: string;
  sugerencias: ConceptoUsado[];
  onGuardar: (g: NuevoGasto) => Promise<void>;
}) {
  const hoy = hoyStr();
  const [fecha, setFecha] = useState(hoy.startsWith(mes) ? hoy : `${mes}-01`);
  const [concepto, setConcepto] = useState("");
  const [categoria, setCategoria] = useState<CategoriaGasto>("fijo");
  const [importe, setImporte] = useState("");
  const [notas, setNotas] = useState("");
  const [conIva, setConIva] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  // Al elegir un concepto ya usado otro mes, se ponen solos su categoría y
  // si lleva IVA; y un pago de impuestos o un seguro se marca sin IVA.
  const cambiarConcepto = (valor: string) => {
    setConcepto(valor);
    const usada = sugerencias.find((s) => s.concepto.toLowerCase() === valor.trim().toLowerCase());
    if (usada) {
      setCategoria(usada.categoria);
      setConIva(usada.conIva);
    } else {
      setConIva(!pareceGastoSinIva(valor));
    }
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const importeCentimos = parsearEuros(importe);
    if (!concepto.trim()) return setMensaje({ tipo: "error", texto: "Escribe qué es el gasto." });
    if (importeCentimos === null) return setMensaje({ tipo: "error", texto: "Escribe un importe válido, por ejemplo 180 o 1.250,50." });
    setMensaje(null);
    setGuardando(true);
    try {
      await onGuardar({ sedeId, fecha, concepto: concepto.trim(), categoria, importeCentimos, notas: notas.trim() || null, conIva });
      // Se queda abierto y vacío para apuntar el siguiente seguido.
      setMensaje({ tipo: "ok", texto: `Apuntado: ${concepto.trim()} · ${euros(importeCentimos)}` });
      setConcepto("");
      setImporte("");
      setNotas("");
      setConIva(true);
    } catch (err) {
      setMensaje({ tipo: "error", texto: (err as Error).message });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-3 border-b border-stone-200 bg-stone-50 p-4">
      <div className="grid gap-3 sm:grid-cols-[9.5rem_1fr_12rem_8rem]">
        <input
          type="date"
          value={fecha}
          min={`${mes}-01`}
          max={ultimoDiaDelMes(mes)}
          onChange={(e) => setFecha(e.target.value)}
          className={CAMPO}
          aria-label="Fecha"
        />
        <input
          value={concepto}
          onChange={(e) => cambiarConcepto(e.target.value)}
          list="conceptos-gasto"
          placeholder="Concepto (p. ej. Alquiler local)"
          maxLength={120}
          className={CAMPO}
          aria-label="Concepto"
        />
        <datalist id="conceptos-gasto">
          {sugerencias.map((s) => (
            <option key={s.concepto} value={s.concepto} />
          ))}
        </datalist>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaGasto)} className={CAMPO} aria-label="Categoría">
          {CATEGORIAS_GASTO.map((c) => (
            <option key={c.valor} value={c.valor}>
              {c.etiqueta}
            </option>
          ))}
        </select>
        <input
          value={importe}
          onChange={(e) => setImporte(e.target.value)}
          inputMode="decimal"
          placeholder="Importe €"
          className={CAMPO + " text-right"}
          aria-label="Importe"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Notas (opcional)"
          maxLength={500}
          className={CAMPO + " min-w-0 flex-1"}
          aria-label="Notas"
        />
        <label className="flex items-center gap-2 text-sm text-stone-700" title="El IVA de una factura se recupera en el modelo 303">
          <input type="checkbox" checked={conIva} onChange={(e) => setConIva(e.target.checked)} className="h-4 w-4 accent-stone-900" />
          Con IVA (21 %)
        </label>
        <button
          type="submit"
          disabled={guardando}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {guardando ? "Guardando…" : "Guardar gasto"}
        </button>
      </div>
      {mensaje && <p className={"text-sm " + (mensaje.tipo === "ok" ? "text-emerald-700" : "text-red-600")}>{mensaje.texto}</p>}
      <p className="text-xs text-stone-400">
        El pago del IVA (modelo 303) no se apunta aquí: Financiero ya lo descuenta solo. Los modelos 111/115, seguros, etc., van sin IVA.
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Barberos
// ---------------------------------------------------------------------------

function TablaBarberos({ datos }: { datos: DatosFinanciero }) {
  const filas = datos.barberos;
  return (
    <TarjetaGrafica titulo={`Barberos · ${etiquetaMes(datos.mes)}`}>
      {filas.length === 0 ? (
        <p className="py-4 text-center text-sm text-stone-400">Ninguna cita cobrada este mes en esta barbería.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left font-mono text-[11px] uppercase tracking-wider text-stone-500">
                <th className="py-2 pr-3">Barbero</th>
                <th className="py-2 pr-3 text-right">Facturación</th>
                <th className="py-2 pr-3 text-right">Citas</th>
                <th className="py-2 pr-3 text-right">Ticket medio</th>
                <th className="py-2 pr-3 text-right">Tramo</th>
                <th className="py-2 text-right">Comisión</th>
              </tr>
            </thead>
            <tbody className="text-stone-700">
              {filas.map((f) => (
                <tr key={f.profesionalId ?? "sin-barbero"} className="border-b border-stone-100">
                  <td className={"py-2 pr-3 " + (f.profesionalId ? "font-medium text-stone-900" : "italic text-stone-400")}>{f.nombre}</td>
                  <td className="py-2 pr-3 text-right">{euros(f.facturacionCentimos)}</td>
                  <td className="py-2 pr-3 text-right">{f.citas}</td>
                  <td className="py-2 pr-3 text-right">{euros(f.ticketMedioCentimos)}</td>
                  <td className="py-2 pr-3 text-right text-stone-500">
                    {f.tramoPorcentaje === null ? "—" : `${f.tramoPorcentaje.toLocaleString("es-ES")} %`}
                  </td>
                  <td className="py-2 text-right font-medium text-red-600">{euros(f.comisionCentimos)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold text-stone-900">
                <td className="pt-2 pr-3">Total</td>
                <td className="pt-2 pr-3 text-right">{euros(datos.actual.facturacionCentimos)}</td>
                <td className="pt-2 pr-3 text-right">{datos.actual.citas}</td>
                <td className="pt-2 pr-3 text-right">
                  {euros(datos.actual.citas > 0 ? Math.round(datos.actual.facturacionCentimos / datos.actual.citas) : 0)}
                </td>
                <td className="pt-2 pr-3" />
                <td className="pt-2 text-right text-red-600">{euros(datos.actual.comisionesCentimos)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="mt-3 text-xs text-stone-400">
            El tramo de cada barbero sale de lo que factura en el mes sumando las dos barberías, igual que en Comisiones; aquí se
            ve solo la parte de esta barbería. La comisión incluye la de productos.
          </p>
        </div>
      )}
    </TarjetaGrafica>
  );
}

// ---------------------------------------------------------------------------
// Gráfico del año
// ---------------------------------------------------------------------------

function GraficoAnual({
  datos,
  mesActual,
  onElegirMes,
}: {
  datos: DatosFinanciero;
  mesActual: string;
  onElegirMes: (mes: string) => void;
}) {
  const filas = datos.anual.map((m) => ({
    mes: m.mes,
    etiqueta: MESES_CORTOS[Number(m.mes.slice(5, 7)) - 1],
    resultado: m.mes > mesActual ? null : m.resultadoCentimos,
  }));
  return (
    <TarjetaGrafica titulo={`Resultado de cada mes · ${datos.mes.slice(0, 4)}`}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={filas}>
          <XAxis dataKey="etiqueta" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 100)}€`} width={64} />
          <Tooltip formatter={(v) => euros(Number(v))} labelFormatter={(l) => String(l)} />
          <ReferenceLine y={0} stroke="#a8a29e" />
          <Bar
            dataKey="resultado"
            name="Resultado"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
            onClick={(_, i) => onElegirMes(filas[i].mes)}
            cursor="pointer"
          >
            {filas.map((f) => (
              <Cell key={f.mes} fill={(f.resultado ?? 0) >= 0 ? "#10b981" : "#ef4444"} fillOpacity={f.mes === datos.mes ? 1 : 0.45} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <p className="mt-2 text-xs text-stone-400">Pulsa una barra para ver ese mes.</p>
    </TarjetaGrafica>
  );
}
