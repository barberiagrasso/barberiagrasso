"use client";

import { useEffect, useState } from "react";
import { TarjetaGrafica, TarjetaKPI, Cargando, SinDatos, BotonExportarCSV, euros } from "./ui";
import {
  FORMAS_PAGO,
  citasConForma,
  etiquetaFormaPago,
  type CitaCobrada,
  type FormaPago,
  type ResumenFormasPago,
} from "@/lib/formasPago";

export interface DatosFormasPago {
  resumen: ResumenFormasPago;
  citas: CitaCobrada[];
}

type Filtro = "todas" | FormaPago;

const POR_PAGINA = 100;

async function cargarDeApi(params: { sedeId: string; desde: string; hasta: string }): Promise<DatosFormasPago> {
  const res = await fetch(`/api/admin/informes/formas-pago?${new URLSearchParams(params)}`, { cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "No se pudieron cargar las formas de pago.");
  return json;
}

function diaCorto(fecha: string): string {
  return new Date(`${fecha}T12:00:00`).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "numeric" });
}

function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  return `${d}/${m}/${a}`;
}

/**
 * Informes → Formas de pago: cuánto se cobró, y en cuántas citas, con
 * efectivo, tarjeta, Bizum, bono u otro; día a día (para cuadrar la caja)
 * y, filtrando por una forma de pago, la lista de esas citas.
 * `cargar` solo se cambia en la vista de prueba local (app/dev).
 */
export default function SeccionFormasPago({
  sedeId,
  desde,
  hasta,
  cargar = cargarDeApi,
}: {
  sedeId: string;
  desde: string;
  hasta: string;
  cargar?: (params: { sedeId: string; desde: string; hasta: string }) => Promise<DatosFormasPago>;
}) {
  const [datos, setDatos] = useState<DatosFormasPago | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [mostrar, setMostrar] = useState(POR_PAGINA);

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setError(null);
    cargar({ sedeId, desde, hasta })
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
  }, [cargar, sedeId, desde, hasta]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (cargando && !datos) return <Cargando />;
  if (!datos) return null;

  const { resumen } = datos;
  // "Sin indicar" solo aparece si hay alguna cita así (citas antiguas).
  const formas = resumen.porForma.filter((f) => f.forma !== "sin_indicar" || f.citas > 0);
  const columnas = FORMAS_PAGO.filter((f) => formas.some((x) => x.forma === f.valor));
  const elegir = (f: Filtro) => {
    setFiltro(f);
    setMostrar(POR_PAGINA);
  };

  const lista = filtro === "todas" ? [] : citasConForma(datos.citas, filtro);
  const totalLista = lista.reduce((acc, c) => acc + c.importeFormaCentimos, 0);

  return (
    <div className={"space-y-5 transition-opacity " + (cargando ? "opacity-60" : "")}>
      {/* --- Filtro por forma de pago --- */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 font-mono text-xs uppercase tracking-wider text-stone-500">Forma de pago</span>
        {(["todas", ...formas.map((f) => f.forma)] as Filtro[]).map((f) => (
          <button
            key={f}
            onClick={() => elegir(f)}
            className={
              "rounded-lg border px-3 py-1.5 text-sm " +
              (filtro === f ? "border-brand-yellow bg-brand-yellow text-brand-yellow-ink" : "border-stone-300 bg-white text-stone-700 hover:border-stone-400")
            }
          >
            {f === "todas" ? "Todas" : etiquetaFormaPago(f)}
          </button>
        ))}
      </div>

      {resumen.totalCitas === 0 ? (
        <SinDatos>Ninguna cita cobrada en este rango.</SinDatos>
      ) : (
        <>
          {/* --- Cuánto y cuántos con cada forma de pago --- */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <button onClick={() => elegir("todas")} className={"text-left " + (filtro === "todas" ? "rounded-lg ring-2 ring-brand-yellow" : "")}>
              <TarjetaKPI etiqueta="Total cobrado" valor={euros(resumen.totalCentimos)} subtitulo={`${resumen.totalCitas} citas`} />
            </button>
            {formas.map((f) => (
              <button
                key={f.forma}
                onClick={() => elegir(f.forma)}
                className={"text-left " + (filtro === f.forma ? "rounded-lg ring-2 ring-brand-yellow" : "")}
              >
                <TarjetaKPI
                  etiqueta={etiquetaFormaPago(f.forma)}
                  valor={euros(f.importeCentimos)}
                  subtitulo={`${f.citas} ${f.citas === 1 ? "cita" : "citas"} · ${f.porcentaje.toLocaleString("es-ES")} %`}
                />
              </button>
            ))}
          </div>
          {resumen.citasMixtas > 0 && (
            <p className="-mt-2 text-xs text-stone-400">
              {resumen.citasMixtas} {resumen.citasMixtas === 1 ? "cita se pagó" : "citas se pagaron"} con varias formas a la vez: cada parte cuenta
              en la suya (por eso la suma de citas de las tarjetas puede ser mayor que el total).
            </p>
          )}

          {/* --- Citas de la forma de pago elegida --- */}
          {filtro !== "todas" && (
            <TarjetaGrafica
              titulo={`Pagadas con ${etiquetaFormaPago(filtro)} · ${lista.length} ${lista.length === 1 ? "cita" : "citas"} · ${euros(totalLista)}`}
              accion={
                <BotonExportarCSV
                  nombreArchivo={`citas-${filtro}-${desde}-a-${hasta}`}
                  filas={lista.map((c) => ({
                    Fecha: fechaCorta(c.fecha),
                    Hora: c.hora,
                    Cliente: c.cliente,
                    Barbero: c.barbero,
                    [`Importe en ${etiquetaFormaPago(filtro)} (€)`]: (c.importeFormaCentimos / 100).toFixed(2),
                    "Pago mixto": c.mixta ? "sí" : "no",
                  }))}
                />
              }
            >
              {lista.length === 0 ? (
                <SinDatos>Ninguna cita pagada con {etiquetaFormaPago(filtro).toLowerCase()} en este rango.</SinDatos>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 text-left font-mono text-[11px] uppercase tracking-wider text-stone-500">
                        <th className="py-2 pr-3">Fecha</th>
                        <th className="py-2 pr-3">Hora</th>
                        <th className="py-2 pr-3">Cliente</th>
                        <th className="py-2 pr-3">Barbero</th>
                        <th className="py-2 text-right">Importe</th>
                      </tr>
                    </thead>
                    <tbody className="text-stone-700">
                      {lista.slice(0, mostrar).map((c) => (
                        <tr key={c.id} className="border-b border-stone-100">
                          <td className="whitespace-nowrap py-1.5 pr-3 text-stone-500">{fechaCorta(c.fecha)}</td>
                          <td className="py-1.5 pr-3 text-stone-500">{c.hora}</td>
                          <td className="py-1.5 pr-3 font-medium text-stone-900">{c.cliente}</td>
                          <td className="py-1.5 pr-3">{c.barbero}</td>
                          <td className="whitespace-nowrap py-1.5 text-right font-medium text-stone-900">
                            {euros(c.importeFormaCentimos)}
                            {c.mixta && <span className="ml-1.5 text-[11px] font-normal text-stone-400">(mixto)</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {lista.length > mostrar && (
                    <button
                      onClick={() => setMostrar((n) => n + POR_PAGINA)}
                      className="mt-3 text-sm text-stone-600 underline decoration-stone-300 underline-offset-2 hover:text-stone-900"
                    >
                      Mostrar {Math.min(POR_PAGINA, lista.length - mostrar)} más (de {lista.length - mostrar} restantes)
                    </button>
                  )}
                </div>
              )}
            </TarjetaGrafica>
          )}

          {/* --- Día a día, para cuadrar la caja --- */}
          <TarjetaGrafica
            titulo="Día a día · para cuadrar la caja"
            accion={
              <BotonExportarCSV
                nombreArchivo={`formas-de-pago-${desde}-a-${hasta}`}
                filas={resumen.porDia.map((d) => ({
                  Fecha: fechaCorta(d.fecha),
                  ...Object.fromEntries(columnas.map((c) => [`${c.etiqueta} (€)`, (d.porForma[c.valor] / 100).toFixed(2)])),
                  "Total (€)": (d.totalCentimos / 100).toFixed(2),
                }))}
              />
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm" style={{ minWidth: 160 + 110 * (columnas.length + 1) }}>
                <thead>
                  <tr className="border-b border-stone-200 font-mono text-[11px] uppercase tracking-wider text-stone-500">
                    <th className="py-2 pr-3 text-left">Día</th>
                    {columnas.map((c) => (
                      <th key={c.valor} className={"px-2 py-2 text-right " + (filtro === c.valor ? "bg-amber-50 text-stone-900" : "")}>
                        {c.etiqueta}
                      </th>
                    ))}
                    <th className="py-2 pl-2 text-right text-stone-900">Total</th>
                  </tr>
                </thead>
                <tbody className="text-stone-700">
                  {[...resumen.porDia].reverse().map((d) => (
                    <tr key={d.fecha} className="border-b border-stone-100">
                      <td className="whitespace-nowrap py-1.5 pr-3 capitalize text-stone-600">{diaCorto(d.fecha)}</td>
                      {columnas.map((c) => (
                        <td key={c.valor} className={"whitespace-nowrap px-2 py-1.5 text-right " + (filtro === c.valor ? "bg-amber-50 font-medium text-stone-900" : "")}>
                          {d.porForma[c.valor] > 0 ? euros(d.porForma[c.valor]) : <span className="text-stone-300">—</span>}
                        </td>
                      ))}
                      <td className="whitespace-nowrap py-1.5 pl-2 text-right font-semibold text-stone-900">{euros(d.totalCentimos)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-stone-200 font-semibold text-stone-900">
                    <td className="py-2 pr-3">Total</td>
                    {columnas.map((c) => (
                      <td key={c.valor} className={"whitespace-nowrap px-2 py-2 text-right " + (filtro === c.valor ? "bg-amber-50" : "")}>
                        {euros(resumen.porForma.find((f) => f.forma === c.valor)?.importeCentimos ?? 0)}
                      </td>
                    ))}
                    <td className="whitespace-nowrap py-2 pl-2 text-right">{euros(resumen.totalCentimos)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-2 text-xs text-stone-400">
              Lo cobrado cada día con cada forma de pago (mismo importe que Ingresos). El efectivo del día es lo que debería haber
              en caja; la tarjeta, lo que debería marcar el datáfono.
            </p>
          </TarjetaGrafica>
        </>
      )}
    </div>
  );
}
