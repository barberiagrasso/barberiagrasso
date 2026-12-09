"use client";

// Pestaña "Beneficio Neto ★" dentro de Financiero: el año de UNA barbería
// (la elegida arriba), mes a mes y en total, hasta el beneficio neto
// (facturación − IVA − comisiones − gastos; sin Impuesto de Sociedades, a
// petición del dueño), más la estimación del IVA que se paga cada
// trimestre (modelo 303). Basada en la página Beneficio Neto del
// dashboard financiero anterior (grasso-saas), con los datos que ya tiene
// este sistema.

import { useEffect, useState, type ReactNode } from "react";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { euros } from "@/lib/formato";
import { etiquetaMes, mesActualStr } from "@/lib/comisiones";
import {
  CATEGORIAS_GASTO,
  MES_INICIO_FINANCIERO,
  aniosFinanciero,
  calcularBeneficioNeto,
  ivaPorTrimestre,
  mesesDelAnio,
  type BeneficioNeto as TotalesBeneficio,
  type DatosFinanciero,
  type MesFinanciero,
} from "@/lib/financiero";
import { TarjetaGrafica, TarjetaKPI, Cargando } from "../informes/ui";
import type { FuenteFinanciero } from "./FinancieroClient";

const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const PILDORA = "rounded-full border px-3 py-1 text-xs ";
const PILDORA_ACTIVA = "border-brand-yellow bg-brand-yellow font-semibold text-brand-yellow-ink";
const PILDORA_INACTIVA = "border-stone-300 bg-white text-stone-700 hover:border-stone-400";

const corto = (mes: string) => MESES_CORTOS[Number(mes.slice(5, 7)) - 1];
const pct = (v: number) => `${v.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`;
const colorSigno = (v: number) => (v >= 0 ? "text-emerald-700" : "text-red-700");

type Seleccion = "total" | string; // "total" o un mes "YYYY-MM"

export default function BeneficioNeto({
  sedeId,
  nombreSede,
  fuente,
}: {
  sedeId: string;
  nombreSede: string;
  fuente: FuenteFinanciero;
}) {
  const mesActual = mesActualStr();
  const anioActual = Number(mesActual.slice(0, 4));
  const anios = aniosFinanciero(anioActual);
  const [anio, setAnio] = useState(Math.max(anioActual, anios[0]));
  const [sel, setSel] = useState<Seleccion>("total");
  const [datos, setDatos] = useState<DatosFinanciero | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Cualquier mes del año trae el año entero (DatosFinanciero.anual).
    const referencia = anio === anioActual && mesActual >= MES_INICIO_FINANCIERO ? mesActual : mesesDelAnio(anio)[0];
    let cancelado = false;
    setCargando(true);
    setError(null);
    fuente
      .cargar(sedeId, referencia)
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
  }, [fuente, sedeId, anio, anioActual, mesActual]);

  const vigentes = datos && datos.sedeId === sedeId && datos.mes.startsWith(`${anio}-`) ? datos : null;

  return (
    <div className="space-y-5">
      {/* --- Año, meses y total --- */}
      <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-mono text-xs uppercase tracking-wider text-stone-500">Año</span>
          {anios.map((a) => (
            <button
              key={a}
              onClick={() => {
                setAnio(a);
                setSel("total");
              }}
              className={"rounded-lg border px-3 py-1.5 text-sm " + (a === anio ? PILDORA_ACTIVA : PILDORA_INACTIVA)}
            >
              {a}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {mesesDelAnio(anio).map((m) => (
            <button
              key={m}
              onClick={() => setSel(m)}
              className={PILDORA + (sel === m ? PILDORA_ACTIVA : PILDORA_INACTIVA) + (m > mesActual && sel !== m ? " opacity-50" : "")}
            >
              {etiquetaMes(m).split(" ")[0]}
            </button>
          ))}
          <button
            onClick={() => setSel("total")}
            className={
              PILDORA +
              "uppercase tracking-wider " +
              (sel === "total" ? "border-stone-900 bg-stone-900 font-semibold text-brand-yellow" : PILDORA_INACTIVA)
            }
          >
            Total {anio}
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!vigentes && cargando && <Cargando />}
      {vigentes && (
        <div className={"space-y-5 transition-opacity " + (cargando ? "opacity-60" : "")}>
          <Contenido datos={vigentes} anio={anio} sel={sel} mesActual={mesActual} nombreSede={nombreSede} onElegir={setSel} />
        </div>
      )}
    </div>
  );
}

function Contenido({
  datos,
  anio,
  sel,
  mesActual,
  nombreSede,
  onElegir,
}: {
  datos: DatosFinanciero;
  anio: number;
  sel: Seleccion;
  mesActual: string;
  nombreSede: string;
  onElegir: (s: Seleccion) => void;
}) {
  const meses = datos.anual;
  // Solo cuentan los meses que ya han empezado (los futuros salen con «—»).
  const conDatos = meses.filter((m) => m.mes <= mesActual);
  const total = calcularBeneficioNeto(conDatos);
  const delMes = (m: MesFinanciero) => calcularBeneficioNeto([m]);

  const sinDatos = sel !== "total" && sel > mesActual;
  const mesElegido = meses.find((m) => m.mes === sel);
  const b: TotalesBeneficio = sel === "total" ? total : calcularBeneficioNeto(mesElegido && !sinDatos ? [mesElegido] : []);

  const periodoTotal = conDatos.length
    ? `${corto(conDatos[0].mes)}–${corto(conDatos[conDatos.length - 1].mes)} ${anio}`
    : `${anio}, todavía sin datos`;
  const periodo = sel === "total" ? periodoTotal : etiquetaMes(sel);
  const mediaMensual = total.meses > 0 ? Math.round(total.beneficioNetoCentimos / total.meses) : 0;
  const mesesSinGastos = conDatos.filter((m) => m.facturacionCentimos > 0 && m.gastosCentimos === 0);
  const avisoSinGastos =
    sel === "total" ? mesesSinGastos : mesesSinGastos.filter((m) => m.mes === sel);

  return (
    <>
      <div>
        <h2 className="text-lg font-bold text-stone-900">
          Beneficio neto — <span className="text-brand-yellow-dark">{nombreSede}</span>
        </h2>
        <p className="text-sm text-stone-500">
          {periodo} · datos solo de esta barbería (para ver la otra, cámbiala arriba).
        </p>
      </div>

      {sinDatos && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {etiquetaMes(sel)} todavía no ha empezado: cuando haya citas cobradas y gastos apuntados, se calculará solo.
        </p>
      )}

      {/* --- Números clave --- */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <TarjetaKPI etiqueta="Facturación" valor={sinDatos ? "—" : euros(b.facturacionCentimos)} subtitulo={periodo} />
        <TarjetaKPI
          etiqueta="Beneficio neto"
          valor={sinDatos ? "—" : euros(b.beneficioNetoCentimos)}
          subtitulo={b.margenPct === null ? periodo : `se queda el ${pct(b.margenPct)} de lo facturado`}
          colorSubtitulo={b.margenPct === null ? "neutro" : b.beneficioNetoCentimos >= 0 ? "verde" : "rojo"}
        />
        <div className="col-span-2 md:col-span-1">
          {sel === "total" ? (
            <TarjetaKPI
              etiqueta="Media mensual"
              valor={euros(mediaMensual)}
              subtitulo={total.meses > 0 ? `si sigue así, ${euros(mediaMensual * 12)} al año` : "sin meses con datos"}
            />
          ) : (
            <TarjetaKPI etiqueta="Ticket medio" valor={sinDatos ? "—" : euros(b.citas > 0 ? Math.round(b.facturacionCentimos / b.citas) : 0)} subtitulo={`${b.citas} citas cobradas`} />
          )}
        </div>
      </div>

      <CuentaResultados b={b} sinDatos={sinDatos} avisoSinGastos={avisoSinGastos.map((m) => etiquetaMes(m.mes).split(" ")[0]).join(", ")} />
      <IvaTrimestral meses={meses} mesActual={mesActual} anio={anio} />

      <TarjetaGrafica titulo={`Beneficio neto de cada mes · ${nombreSede} ${anio}`}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={meses.map((m) => ({ mes: m.mes, etiqueta: corto(m.mes), neto: m.mes > mesActual ? null : delMes(m).beneficioNetoCentimos }))}>
            <XAxis dataKey="etiqueta" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 100)}€`} width={64} />
            <Tooltip formatter={(v) => euros(Number(v))} />
            <ReferenceLine y={0} stroke="#a8a29e" />
            <Bar dataKey="neto" name="Beneficio neto" radius={[4, 4, 0, 0]} isAnimationActive={false} cursor="pointer" onClick={(_, i) => onElegir(meses[i].mes)}>
              {meses.map((m) => {
                const v = m.mes > mesActual ? 0 : delMes(m).beneficioNetoCentimos;
                return <Cell key={m.mes} fill={v >= 0 ? "#10b981" : "#ef4444"} fillOpacity={sel === "total" || sel === m.mes ? 1 : 0.35} />;
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </TarjetaGrafica>

      <TablaMesAMes meses={meses} total={total} mesActual={mesActual} sel={sel} anio={anio} onElegir={onElegir} />
    </>
  );
}

// ---------------------------------------------------------------------------

function CuentaResultados({ b, sinDatos, avisoSinGastos }: { b: TotalesBeneficio; sinDatos: boolean; avisoSinGastos: string }) {
  const linea = (etiqueta: ReactNode, valor: number, opciones: { resta?: boolean; fuerte?: boolean; sangria?: boolean; color?: string } = {}) => (
    <div
      className={
        "flex items-baseline justify-between gap-3 " +
        (opciones.fuerte ? "mt-1 border-t-2 border-stone-200 pt-2 font-bold" : opciones.sangria ? "py-0.5 pl-5 text-xs text-stone-500" : "border-b border-stone-100 py-1.5 text-sm")
      }
    >
      <span className={opciones.fuerte ? "text-stone-900" : opciones.sangria ? "" : "text-stone-700"}>
        {opciones.resta ? "− " : ""}
        {etiqueta}
      </span>
      <span className={"whitespace-nowrap " + (opciones.color ?? (opciones.resta && !opciones.sangria && valor !== 0 ? "text-red-600" : "text-stone-900"))}>
        {sinDatos ? "—" : euros(opciones.resta && !opciones.sangria && valor !== 0 ? -valor : valor)}
      </span>
    </div>
  );

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-5">
      <div className="mb-2 font-mono text-xs uppercase tracking-wider text-stone-500">Cuenta de resultados</div>
      {linea("Facturación (lo cobrado, con IVA)", b.facturacionCentimos)}
      {linea(
        <>
          IVA a Hacienda <span className="text-xs text-stone-400">cobrado {euros(b.ivaCobradoCentimos)} − de gastos {euros(b.ivaGastosCentimos)}</span>
        </>,
        b.ivaCentimos,
        { resta: true },
      )}
      {linea("Comisiones de los barberos", b.comisionesCentimos, { resta: true })}
      {linea("Gastos", b.gastosCentimos, { resta: true })}
      {CATEGORIAS_GASTO.filter((c) => b.gastosPorCategoria[c.valor] > 0).map((c) => (
        <div key={c.valor}>{linea(c.etiqueta, b.gastosPorCategoria[c.valor], { sangria: true })}</div>
      ))}
      <div
        className={
          "mt-2 flex items-baseline justify-between rounded-md border-t-2 border-stone-200 px-2 py-2 " +
          (b.beneficioNetoCentimos >= 0 ? "bg-emerald-50" : "bg-red-50")
        }
      >
        <span className="font-bold text-stone-900">= BENEFICIO NETO</span>
        <span className={"text-lg font-bold " + colorSigno(b.beneficioNetoCentimos)}>{sinDatos ? "—" : euros(b.beneficioNetoCentimos)}</span>
      </div>
      {avisoSinGastos && (
        <p className="mt-3 text-xs text-amber-700">⚠ Sin gastos apuntados en {avisoSinGastos}: ese beneficio sale más alto de lo real.</p>
      )}
    </div>
  );
}

function IvaTrimestral({ meses, mesActual, anio }: { meses: MesFinanciero[]; mesActual: string; anio: number }) {
  const trimestres = ivaPorTrimestre(meses.filter((m) => m.mes <= mesActual), anio);
  const conDatos = trimestres.filter((t) => t.mesesConDatos.length > 0);
  const totalCobrado = conDatos.reduce((acc, t) => acc + t.cobradoCentimos, 0);
  const totalGastos = conDatos.reduce((acc, t) => acc + t.gastosCentimos, 0);
  const totalAPagar = totalCobrado - totalGastos;

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="font-mono text-xs uppercase tracking-wider text-stone-500">IVA de los 4 trimestres · {anio}</div>
          <p className="text-xs text-stone-400">Estimación del modelo 303: el IVA de las citas cobradas menos el de los gastos con IVA.</p>
        </div>
        {conDatos.length > 0 && (
          <div className="text-sm text-stone-600">
            Total {anio}: <span className={"font-bold " + (totalAPagar >= 0 ? "text-red-600" : "text-emerald-700")}>{euros(Math.abs(totalAPagar))}</span>{" "}
            {totalAPagar >= 0 ? "a pagar" : "a compensar"}
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {trimestres.map((t) => {
          const empezado = t.meses[0] <= mesActual;
          const cerrado = t.meses[2] < mesActual;
          const estado = t.antesDeFinanciero ? "sin datos" : !empezado ? "por llegar" : cerrado ? "cerrado" : "en curso";
          const conCifras = !t.antesDeFinanciero && empezado;
          return (
            <div
              key={t.trimestre}
              className={
                "flex flex-col rounded-md border p-3 " +
                (t.antesDeFinanciero ? "border-dashed border-stone-200 bg-stone-50" : empezado && !cerrado ? "border-brand-yellow" : "border-stone-200")
              }
            >
              <div className="flex items-baseline justify-between">
                <span className={"text-lg font-bold " + (t.antesDeFinanciero ? "text-stone-400" : "text-stone-900")}>
                  {t.trimestre}T <span className="text-xs font-normal text-stone-400">{t.meses.map(corto).join(" · ")}</span>
                </span>
                <span className="text-[10px] uppercase tracking-wider text-stone-400">{estado}</span>
              </div>

              {conCifras ? (
                <div className="mt-2 space-y-0.5">
                  <div className="flex justify-between text-xs text-stone-500">
                    <span>IVA cobrado</span>
                    <span>{euros(t.cobradoCentimos)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-stone-500">
                    <span>− IVA de los gastos</span>
                    <span>{euros(t.gastosCentimos)}</span>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-stone-100 pt-1">
                    <span className="text-sm text-stone-700">{t.aPagarCentimos >= 0 ? "A pagar" : "A compensar"}</span>
                    <span className={"text-lg font-bold " + (t.aPagarCentimos >= 0 ? "text-red-600" : "text-emerald-700")}>
                      {euros(Math.abs(t.aPagarCentimos))}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-2 flex-1 text-xs text-stone-400">
                  {t.antesDeFinanciero
                    ? "Antes de que empezara Financiero (octubre de 2026): este sistema no tiene datos de estos meses."
                    : "Se calculará cuando empiece el trimestre."}
                </p>
              )}
              <p className="mt-2 text-[11px] text-stone-400">
                Se presenta {t.plazo}
                {empezado && !cerrado && !t.antesDeFinanciero ? " · todavía puede cambiar" : ""}
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-stone-400">
        Es solo de esta barbería. Si las dos son la misma empresa, el 303 es uno: suma el de las dos.
      </p>
    </div>
  );
}

function TablaMesAMes({
  meses,
  total,
  mesActual,
  sel,
  anio,
  onElegir,
}: {
  meses: MesFinanciero[];
  total: TotalesBeneficio;
  mesActual: string;
  sel: Seleccion;
  anio: number;
  onElegir: (s: Seleccion) => void;
}) {
  const columnas = meses.map((m) => ({ mes: m.mes, b: m.mes > mesActual ? null : calcularBeneficioNeto([m]) }));
  const filas: { etiqueta: string; valor: (b: TotalesBeneficio) => number; resta?: boolean; fuerte?: boolean }[] = [
    { etiqueta: "Facturación", valor: (b) => b.facturacionCentimos },
    { etiqueta: "− IVA a Hacienda", valor: (b) => b.ivaCentimos, resta: true },
    { etiqueta: "− Comisiones", valor: (b) => b.comisionesCentimos, resta: true },
    { etiqueta: "− Gastos", valor: (b) => b.gastosCentimos, resta: true },
    { etiqueta: "= BENEFICIO NETO", valor: (b) => b.beneficioNetoCentimos, fuerte: true },
  ];
  const celda = (v: number | null, f: (typeof filas)[number]) => {
    if (v === null) return <span className="text-stone-300">—</span>;
    const mostrado = f.resta && v !== 0 ? -v : v; // sin "-0,00 €"
    return <span className={f.fuerte ? colorSigno(v) : f.resta && v !== 0 ? "text-red-600" : "text-stone-800"}>{euros(mostrado)}</span>;
  };
  const resaltar = (clave: Seleccion) => (sel === clave ? "bg-amber-50" : "");

  return (
    <TarjetaGrafica titulo={`Mes a mes · ${anio}`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ minWidth: 220 + 110 * (columnas.length + 1) }}>
          <thead>
            <tr className="border-b-2 border-stone-200 font-mono text-[11px] uppercase tracking-wider">
              <th className="py-2 pr-3 text-left" />
              {columnas.map((c) => (
                <th
                  key={c.mes}
                  onClick={() => onElegir(c.mes)}
                  className={"cursor-pointer px-2 py-2 text-right " + (c.b ? "text-stone-500" : "text-stone-300") + " " + resaltar(c.mes)}
                >
                  {corto(c.mes)}
                </th>
              ))}
              <th onClick={() => onElegir("total")} className={"cursor-pointer px-2 py-2 text-right text-stone-900 " + resaltar("total")}>
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.etiqueta} className={f.fuerte ? "border-t-2 border-stone-200 font-semibold" : "border-b border-stone-100"}>
                <td className={"whitespace-nowrap py-2 pr-3 " + (f.fuerte ? "text-stone-900" : "text-stone-600")}>{f.etiqueta}</td>
                {columnas.map((c) => (
                  <td key={c.mes} className={"whitespace-nowrap px-2 py-2 text-right " + resaltar(c.mes)}>
                    {celda(c.b ? f.valor(c.b) : null, f)}
                  </td>
                ))}
                <td className={"whitespace-nowrap px-2 py-2 text-right font-semibold " + resaltar("total")}>{celda(f.valor(total), f)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-stone-400">
        Pulsa un mes o TOTAL para ver su desglose arriba. Los meses con «—» todavía no han empezado; el TOTAL solo suma meses con datos.
      </p>
    </TarjetaGrafica>
  );
}
