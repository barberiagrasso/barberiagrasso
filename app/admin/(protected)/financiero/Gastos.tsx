"use client";

// Pestaña "Gastos" dentro de Financiero: los gastos de una barbería por
// año → trimestre → mes. Va por trimestres porque el IVA de los gastos con
// factura se descuenta del IVA a pagar de cada trimestre (modelo 303); en
// la cabecera de cada trimestre se ve cuánto IVA de gastos lleva y el IVA
// a pagar estimado que queda.

import { useEffect, useState, type FormEvent } from "react";
import { euros } from "@/lib/formato";
import { etiquetaMes, mesActualStr } from "@/lib/comisiones";
import {
  CATEGORIAS_GASTO,
  MES_INICIO_FINANCIERO,
  aniosFinanciero,
  etiquetaCategoria,
  gastosDelMes,
  ivaCobradoPorForma,
  ivaIncluidoCentimos,
  ivaPorTrimestre,
  mesesDelAnio,
  pareceGastoSinIva,
  trimestresDelAnio,
  type CategoriaGasto,
  type ConceptoUsado,
  type DatosFinanciero,
  type GastoFinanciero,
} from "@/lib/financiero";
import { etiquetaFormaPago, type FormaPago } from "@/lib/formasPago";
import { Cargando } from "../informes/ui";
import type { FuenteFinanciero, NuevoGasto } from "./FinancieroClient";

const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const BOTON = "rounded-lg border px-3 py-1.5 text-sm ";
const BOTON_ACTIVO = "border-brand-yellow bg-brand-yellow text-brand-yellow-ink";
const BOTON_INACTIVO = "border-stone-300 bg-white text-stone-700 hover:border-stone-400";
const CAMPO = "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900";

const corto = (mes: string) => MESES_CORTOS[Number(mes.slice(5, 7)) - 1];

// Orden en que se enseña la facturación por forma de pago en cada trimestre.
const ORDEN_FORMAS: FormaPago[] = ["tarjeta", "bizum", "efectivo", "bono", "otro", "sin_indicar"];
// Las tres principales salen siempre, aunque estén a 0; las demás, solo si hay algo.
const FORMAS_SIEMPRE: FormaPago[] = ["tarjeta", "bizum", "efectivo"];

// % de comisión del datáfono: lo escribe el dueño y se recuerda en este
// navegador (es solo para su cálculo; no se guarda en la base de datos).
const CLAVE_COMISION_DATAFONO = "grasso.financiero.comisionDatafono";

function leerComisionGuardada(): string {
  try {
    return window.localStorage.getItem(CLAVE_COMISION_DATAFONO) ?? "";
  } catch {
    return "";
  }
}

/** "0,8" → 0.8. null si está vacío o no es un % razonable (0–10). */
function porcentajeValido(texto: string): number | null {
  const n = Number(texto.trim().replace(",", "."));
  return texto.trim() !== "" && Number.isFinite(n) && n > 0 && n <= 10 ? n : null;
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

export default function GastosTrimestres({
  sedeId,
  fuente,
  mesInicial,
}: {
  sedeId: string;
  fuente: FuenteFinanciero;
  /** Mes elegido en el Resumen: se abre su año y su mes. */
  mesInicial: string;
}) {
  const mesActual = mesActualStr();
  const anioActual = Number(mesActual.slice(0, 4));
  const anios = aniosFinanciero(anioActual);
  const [anio, setAnio] = useState(Number(mesInicial.slice(0, 4)));
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set([mesInicial]));
  const [formMes, setFormMes] = useState<string | null>(null);
  const [datos, setDatos] = useState<DatosFinanciero | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  // Esta pestaña solo se pinta en el navegador (no en el servidor), así que
  // se puede leer el % guardado directamente al empezar.
  const [comisionTexto, setComisionTexto] = useState(leerComisionGuardada);
  const comisionPct = porcentajeValido(comisionTexto);
  const cambiarComision = (texto: string) => {
    setComisionTexto(texto);
    try {
      window.localStorage.setItem(CLAVE_COMISION_DATAFONO, texto);
    } catch {
      // sin almacenamiento (modo privado): se usa solo mientras la página esté abierta
    }
  };

  useEffect(() => {
    // Cualquier mes del año trae todos los gastos de la sede y el IVA del año.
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
  }, [fuente, sedeId, anio, anioActual, mesActual, recarga]);

  const recargar = () => setRecarga((n) => n + 1);
  const vigentes = datos && datos.sedeId === sedeId && datos.mes.startsWith(`${anio}-`) ? datos : null;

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
      recargar();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const trimestres = trimestresDelAnio(anio);
  const ivaTrimestres = vigentes ? ivaPorTrimestre(vigentes.anual.filter((m) => m.mes <= mesActual), anio) : [];
  const gastosAnio = vigentes ? vigentes.gastosSede.filter((g) => g.fecha.startsWith(`${anio}-`)) : [];
  const totalAnio = gastosAnio.reduce((acc, g) => acc + g.importeCentimos, 0);
  const ivaGastosAnio = gastosAnio.reduce((acc, g) => acc + (g.conIva ? ivaIncluidoCentimos(g.importeCentimos) : 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <span className="mr-1 font-mono text-xs uppercase tracking-wider text-stone-500">Año</span>
          {anios.map((a) => (
            <button
              key={a}
              onClick={() => {
                setAnio(a);
                setFormMes(null);
              }}
              className={BOTON + (a === anio ? BOTON_ACTIVO : BOTON_INACTIVO)}
            >
              {a}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-stone-600">
          Comisión del datáfono
          <input
            value={comisionTexto}
            onChange={(e) => cambiarComision(e.target.value)}
            inputMode="decimal"
            placeholder="p. ej. 0,8"
            className="w-20 rounded-lg border border-stone-300 bg-white px-2 py-1 text-right text-sm text-stone-900"
            aria-label="Comisión del datáfono en %"
          />
          %
        </label>
        {vigentes && (
          <div className="text-sm text-stone-600">
            Gastos {anio}: <span className="font-semibold text-red-600">{euros(totalAnio)}</span>
            <span className="mx-2 text-stone-300">·</span>
            IVA de los gastos: <span className="font-semibold text-emerald-700">{euros(ivaGastosAnio)}</span>
          </div>
        )}
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!vigentes && cargando && <Cargando />}

      {vigentes && (
        <div className={"space-y-5 transition-opacity " + (cargando ? "opacity-60" : "")}>
          {!vigentes.gastosDisponibles && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              Los gastos todavía no están activos en la base de datos (falta ejecutar <code>supabase/anadir-financiero.sql</code>).
            </p>
          )}

          {trimestres.map(({ trimestre, meses }) => {
            const porMes = meses.map((m) => ({ mes: m, ...gastosDelMes(vigentes.gastosSede, m) }));
            const totalT = porMes.reduce((acc, m) => acc + m.totalCentimos, 0);
            const ivaGastosT = porMes.reduce((acc, m) => acc + m.ivaCentimos, 0);
            const iva = ivaTrimestres.find((t) => t.trimestre === trimestre);
            const empezado = meses[0] <= mesActual;
            const cerrado = meses[meses.length - 1] < mesActual;
            const enCurso = empezado && !cerrado;
            // Facturación del trimestre (meses ya empezados), por forma de pago.
            const mesesFact = vigentes.anual.filter((m) => meses.includes(m.mes) && m.mes <= mesActual);
            const facturacionT = mesesFact.reduce((acc, m) => acc + m.facturacionCentimos, 0);
            const porFormaT = Object.fromEntries(
              ORDEN_FORMAS.map((f) => [f, mesesFact.reduce((acc, m) => acc + m.facturacionPorForma[f], 0)]),
            ) as Record<FormaPago, number>;
            return (
              <section key={trimestre} className={"rounded-lg border-2 bg-white " + (enCurso ? "border-brand-yellow" : "border-stone-200")}>
                {/* --- Cabecera del trimestre: gastos e IVA --- */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-stone-50 px-4 py-3">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <h3 className="text-lg font-bold text-stone-900">
                        {trimestre}T {anio}
                      </h3>
                      <span className="text-xs text-stone-400">{meses.map(corto).join(" · ")}</span>
                      <span className="text-[10px] uppercase tracking-wider text-stone-400">
                        {!empezado ? "por llegar" : cerrado ? "cerrado" : "en curso"}
                      </span>
                    </div>
                    {iva && <p className="text-[11px] text-stone-400">IVA (303) se presenta {iva.plazo}</p>}
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                    <Cifra etiqueta="Gastos" valor={euros(totalT)} color="text-red-600" />
                    <Cifra etiqueta="IVA de los gastos" valor={euros(ivaGastosT)} color="text-emerald-700" ayuda="se descuenta del IVA a pagar" />
                    {empezado && iva ? (
                      <Cifra
                        etiqueta={iva.aPagarCentimos >= 0 ? "IVA a pagar (estimado)" : "IVA a compensar"}
                        valor={euros(Math.abs(iva.aPagarCentimos))}
                        color={iva.aPagarCentimos >= 0 ? "text-stone-900" : "text-emerald-700"}
                        ayuda={`cobrado ${euros(iva.cobradoCentimos)} − de gastos ${euros(iva.gastosCentimos)}`}
                      />
                    ) : (
                      <Cifra etiqueta="IVA a pagar" valor="—" color="text-stone-400" ayuda="cuando empiece el trimestre" />
                    )}
                  </div>
                </div>

                {/* --- Facturación e IVA de cada forma de pago (informativo) --- */}
                {empezado && (
                  <DesgloseFormasPago
                    porForma={porFormaT}
                    facturacionCentimos={facturacionT}
                    ivaTotalCentimos={iva?.cobradoCentimos ?? ivaIncluidoCentimos(facturacionT)}
                    comisionPct={comisionPct}
                  />
                )}

                {/* --- Meses del trimestre --- */}
                <div className="divide-y divide-stone-200">
                  {porMes.map(({ mes, gastos, totalCentimos, ivaCentimos }) => {
                    const abierto = abiertos.has(mes);
                    return (
                      <div key={mes}>
                        <div className={"flex flex-wrap items-center justify-between gap-2 px-4 py-3 " + (mes === mesInicial ? "bg-amber-50/50" : "")}>
                          <button onClick={() => alternar(mes)} className="flex items-baseline gap-3 text-left" aria-expanded={abierto}>
                            <span className="w-3 text-xs text-stone-400">{abierto ? "▾" : "▸"}</span>
                            <span className="font-mono text-sm font-semibold uppercase tracking-wider text-stone-800">{etiquetaMes(mes)}</span>
                            <span className="text-xs text-stone-400">
                              {gastos.length} {gastos.length === 1 ? "gasto" : "gastos"}
                              {ivaCentimos > 0 && ` · IVA ${euros(ivaCentimos)}`}
                            </span>
                          </button>
                          <div className="flex items-center gap-3">
                            <span className={"font-semibold " + (totalCentimos > 0 ? "text-red-600" : "text-stone-300")}>{euros(totalCentimos)}</span>
                            <button
                              onClick={() => agregar(mes)}
                              disabled={!vigentes.gastosDisponibles}
                              className="rounded-lg border border-brand-yellow bg-white px-3 py-1.5 text-sm font-semibold text-stone-800 hover:bg-brand-yellow disabled:opacity-40"
                            >
                              {formMes === mes ? "Cerrar" : "+ Agregar"}
                            </button>
                          </div>
                        </div>
                        {abierto && (
                          <div className="border-t border-stone-100">
                            {formMes === mes && (
                              <FormGasto
                                sedeId={sedeId}
                                mes={mes}
                                sugerencias={vigentes.conceptosUsados}
                                onGuardar={async (g) => {
                                  await fuente.crearGasto(g);
                                  recargar();
                                }}
                              />
                            )}
                            {gastos.length === 0 ? (
                              <p className="p-5 text-center text-sm text-stone-400">
                                Aún no hay gastos apuntados en {etiquetaMes(mes).toLowerCase()}. Pulsa «+ Agregar» para apuntar el primero.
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
              </section>
            );
          })}
          <p className="text-xs text-stone-400">
            El IVA de los gastos marcados «con IVA» (facturas al 21 %) se resta del IVA cobrado en las citas para estimar lo que se paga
            cada trimestre. El pago del IVA (modelo 303) no se apunta como gasto: Financiero ya lo descuenta solo.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Lo cobrado en el trimestre con cada forma de pago y el IVA que lleva
 * cada una (el total es la suma de todas, efectivo incluido: es la base
 * del IVA a pagar). Con el % del datáfono, lo que cuesta cobrar con tarjeta.
 */
function DesgloseFormasPago({
  porForma,
  facturacionCentimos,
  ivaTotalCentimos,
  comisionPct,
}: {
  porForma: Record<FormaPago, number>;
  facturacionCentimos: number;
  ivaTotalCentimos: number;
  comisionPct: number | null;
}) {
  const ivaPorForma = ivaCobradoPorForma(porForma, ivaTotalCentimos);
  const formas = ORDEN_FORMAS.filter((f) => FORMAS_SIEMPRE.includes(f) || porForma[f] > 0);
  const pct = (v: number) =>
    facturacionCentimos > 0 ? `${(Math.round((v / facturacionCentimos) * 1000) / 10).toLocaleString("es-ES")} %` : "—";
  const comisionTarjeta = comisionPct === null ? 0 : Math.round((porForma.tarjeta * comisionPct) / 100);

  return (
    <div className="border-b border-stone-200 px-4 py-3">
      <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-stone-500">Facturación e IVA por forma de pago</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left font-mono text-[10px] uppercase tracking-wider text-stone-400">
              <th className="py-1.5 pr-3">Forma de pago</th>
              <th className="py-1.5 pr-3 text-right">Facturación</th>
              <th className="py-1.5 pr-3 text-right">% del total</th>
              <th className="py-1.5 pr-3 text-right">IVA incluido</th>
              <th className="py-1.5 text-right">Comisión datáfono</th>
            </tr>
          </thead>
          <tbody className="text-stone-700">
            {formas.map((f) => (
              <tr key={f} className="border-b border-stone-100">
                <td className="py-1.5 pr-3 font-medium text-stone-900">{etiquetaFormaPago(f)}</td>
                <td className="py-1.5 pr-3 text-right">{euros(porForma[f])}</td>
                <td className="py-1.5 pr-3 text-right text-stone-500">{pct(porForma[f])}</td>
                <td className="py-1.5 pr-3 text-right">{euros(ivaPorForma[f])}</td>
                <td className="py-1.5 text-right">
                  {f !== "tarjeta" ? (
                    <span className="text-stone-300">—</span>
                  ) : comisionPct === null ? (
                    <span className="text-xs text-stone-400">escribe el % arriba</span>
                  ) : (
                    <span className="text-red-600">
                      {euros(comisionTarjeta)} <span className="text-[11px] text-stone-400">({comisionPct.toLocaleString("es-ES")} %)</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold text-stone-900">
              <td className="pt-1.5 pr-3">Total</td>
              <td className="pt-1.5 pr-3 text-right">{euros(facturacionCentimos)}</td>
              <td className="pt-1.5 pr-3 text-right text-stone-500">{facturacionCentimos > 0 ? "100 %" : "—"}</td>
              <td className="pt-1.5 pr-3 text-right">{euros(ivaTotalCentimos)}</td>
              <td className="pt-1.5 text-right text-red-600">{comisionPct === null ? "" : euros(comisionTarjeta)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-stone-400">
        Informativo: el IVA a pagar del trimestre se calcula sobre el total (todas las formas de pago) menos el IVA de los gastos.
      </p>
    </div>
  );
}

function Cifra({ etiqueta, valor, color, ayuda }: { etiqueta: string; valor: string; color: string; ayuda?: string }) {
  return (
    <div className="text-right">
      <div className="font-mono text-[10px] uppercase tracking-wider text-stone-500">{etiqueta}</div>
      <div className={"text-base font-bold " + color}>{valor}</div>
      {ayuda && <div className="text-[10px] text-stone-400">{ayuda}</div>}
    </div>
  );
}

function TablaGastos({ gastos, onQuitar }: { gastos: GastoFinanciero[]; onQuitar: (g: GastoFinanciero) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] text-sm">
        <thead>
          <tr className="border-b border-stone-200 bg-stone-50 text-left font-mono text-[11px] uppercase tracking-wider text-stone-500">
            <th className="px-4 py-2">Fecha</th>
            <th className="px-4 py-2">Concepto</th>
            <th className="px-4 py-2">Categoría</th>
            <th className="px-4 py-2 text-right">Importe</th>
            <th className="px-4 py-2 text-right">IVA</th>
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
              </td>
              <td className="whitespace-nowrap px-4 py-2 text-right font-semibold text-red-600">{euros(g.importeCentimos)}</td>
              <td className="whitespace-nowrap px-4 py-2 text-right">
                {g.conIva ? <span className="text-emerald-700">{euros(ivaIncluidoCentimos(g.importeCentimos))}</span> : <span className="text-xs text-stone-400">sin IVA</span>}
              </td>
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

  const importeCentimos = parsearEuros(importe);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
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
          {conIva && importeCentimos !== null && (
            <span className="text-xs text-emerald-700">→ {euros(ivaIncluidoCentimos(importeCentimos))} de IVA</span>
          )}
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
    </form>
  );
}
