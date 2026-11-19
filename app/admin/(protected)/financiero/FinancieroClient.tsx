"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { euros } from "@/lib/formato";
import { etiquetaMes, mesActualStr, sumarMeses } from "@/lib/comisiones";
import { CATEGORIAS_GASTO, MES_INICIO_FINANCIERO, type CategoriaGasto, type DatosFinanciero } from "@/lib/financiero";
import { TarjetaGrafica, TarjetaKPI, Cargando } from "../informes/ui";
import BeneficioNeto from "./BeneficioNeto";
import GastosTrimestres from "./Gastos";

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
function conSigno(centimos: number): string {
  return centimos > 0 ? `+${euros(centimos)}` : euros(centimos);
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
  const [vista, setVista] = useState<"mes" | "gastos" | "beneficio">("mes");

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
    // `vista` en las dependencias: al volver de la pestaña Gastos se
    // recarga, por si se apuntó o quitó algún gasto.
  }, [fuente, sedeId, mes, vista]);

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
            ["gastos", "Gastos"],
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

      {vista === "gastos" && <GastosTrimestres key={sedeId} sedeId={sedeId} fuente={fuente} mesInicial={mes} />}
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
          <ResumenGastosMes datos={vigentes} onIrAGastos={() => setVista("gastos")} />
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
// Gastos del mes (resumen; se apuntan en la pestaña Gastos)
// ---------------------------------------------------------------------------

function ResumenGastosMes({ datos, onIrAGastos }: { datos: DatosFinanciero; onIrAGastos: () => void }) {
  const a = datos.actual;
  const nombreMes = etiquetaMes(datos.mes).toLowerCase();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-4">
      <div>
        <div className="font-mono text-xs uppercase tracking-wider text-stone-500">Gastos · {etiquetaMes(datos.mes)}</div>
        {datos.gastos.length === 0 ? (
          <p className="text-sm text-stone-500">Aún no hay gastos apuntados en {nombreMes}.</p>
        ) : (
          <p className="text-sm text-stone-700">
            <span className="font-semibold text-red-600">{euros(a.gastosCentimos)}</span> en {datos.gastos.length}{" "}
            {datos.gastos.length === 1 ? "gasto" : "gastos"}
            <span className="mx-2 text-stone-300">·</span>
            IVA de los gastos <span className="font-semibold text-emerald-700">{euros(a.ivaGastosCentimos)}</span>
            <span className="text-xs text-stone-400"> (se descuenta del IVA a pagar)</span>
          </p>
        )}
      </div>
      <button
        onClick={onIrAGastos}
        className="rounded-lg border border-brand-yellow bg-white px-3 py-1.5 text-sm font-semibold text-stone-800 hover:bg-brand-yellow"
      >
        Ver y apuntar gastos →
      </button>
    </div>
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
