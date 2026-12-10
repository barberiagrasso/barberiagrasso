import Link from "next/link";
import { requireAdmin } from "@/lib/adminAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { GrassoMark } from "@/components/brand/GrassoMark";
import AdminNav from "./AdminNav";
import { esEncargadoDeStock } from "@/lib/stockAcceso";
import SignOutButton from "./SignOutButton";
import NuevaCitaRapida from "./NuevaCitaRapida";
import WhatsAppFlotante from "./WhatsAppFlotante";
import InactividadAutoLogout from "./InactividadAutoLogout";
import { pendientesAbiertos } from "@/lib/pendientes";
import { nombreNivel, type CuentaPanel } from "@/lib/nivelAcceso";
import { profesionalesGestionados } from "@/lib/nivelAccesoServidor";

// Cuántos días hacia atrás se cuentan los fallos del asistente para el
// aviso — lo suficiente para no perder de vista uno del fin de semana sin
// arrastrar avisos antiguos indefinidamente.
const DIAS_FALLOS_ASISTENTE = 7;

// Envuelta en su propia función (en vez de llamar a Date.now() directamente
// en el cuerpo del componente) porque la regla react-hooks/purity no deja
// llamar a funciones impuras durante el render de un componente.
function fechaHaceNDiasISO(dias: number): string {
  return new Date(Date.now() - dias * 24 * 3600 * 1000).toISOString();
}

// Solicitudes de vacaciones que ESTA cuenta tiene que aprobar: todas para
// el dueño; para el encargado, las de los barberos de su sede (menos las
// suyas, que las aprueba el dueño); ninguna para un barbero.
async function vacacionesPorAprobar(admin: CuentaPanel): Promise<number> {
  if (admin.rol === "barbero") return 0;
  let consulta = createAdminClient()
    .from("solicitudes_vacaciones")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente");
  if (admin.rol === "encargado") {
    const ids = ((await profesionalesGestionados(admin)) ?? []).filter((id) => id !== admin.profesional_id);
    if (ids.length === 0) return 0;
    consulta = consulta.in("profesional_id", ids);
  }
  const { count } = await consulta;
  return count ?? 0;
}

export default async function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { admin } = await requireAdmin();

  // Datos para el botón flotante de "nueva cita rápida", disponible en
  // todas las páginas del panel (no solo en la Agenda), y para el aviso de
  // monitorización básica (conversaciones escaladas sin atender y fallos
  // recientes del asistente de IA) que se ve desde cualquier pantalla.
  const supabase = createAdminClient();
  const desde = fechaHaceNDiasISO(DIAS_FALLOS_ASISTENTE);
  const [
    { data: sedes },
    { data: servicios },
    { count: escaladasPendientes },
    { count: fallosRecientes },
    { count: erroresSinResolver },
    vacacionesPendientes,
    encargadoStock,
    pendientes,
  ] = await Promise.all([
    supabase.from("sedes").select("id, nombre").order("nombre"),
    supabase
      .from("servicios")
      .select("id, nombre, duracion_minutos, precio_centimos, coste_grassocoins")
      .order("nombre"),
    supabase
      .from("conversaciones")
      .select("id", { count: "exact", head: true })
      .eq("estado", "escalada"),
    supabase
      .from("fallos_asistente")
      .select("id", { count: "exact", head: true })
      .gte("created_at", desde),
    supabase
      .from("errores_sistema")
      .select("id", { count: "exact", head: true })
      .eq("resuelto", false),
    // Solo le interesa a quien aprueba/rechaza (dueño o encargado).
    vacacionesPorAprobar(admin).catch(() => 0),
    // Antes iban uno detrás de otro; en paralelo el panel abre antes.
    admin.rol !== "admin" ? esEncargadoDeStock(admin.id) : Promise.resolve(false),
    admin.rol === "admin" ? pendientesAbiertos().catch(() => []) : Promise.resolve([]),
  ]);

  return (
    <div className="min-h-screen bg-stone-50 md:pl-20 print:pl-0">
      <InactividadAutoLogout />
      <header className="border-b border-black/10 bg-brand-black print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/admin/dashboard" className="flex min-h-11 items-center gap-2" aria-label="Ir a la agenda">
            <GrassoMark className="h-6 w-6 text-brand-yellow" />
            <span className="font-heading text-lg italic text-brand-white">
              Barbería Grasso
            </span>
          </Link>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-sm text-brand-white-dim">
            <span>
              {admin.nombre || "Administrador"}
              {admin.rol === "encargado" && <span className="text-brand-white-dim/70"> · {nombreNivel(admin.rol)}</span>}
            </span>
            <Link
              href="/admin/mi-perfil"
              className="underline decoration-brand-line hover:text-brand-yellow"
            >
              Mi perfil
            </Link>
            <SignOutButton />
          </div>
        </div>
        <div className="border-t border-white/[0.06] bg-brand-black-soft">
          <div className="mx-auto max-w-6xl px-4 py-1 md:py-0">
            <AdminNav rol={admin.rol} encargadoStock={encargadoStock} />
          </div>
        </div>
      </header>
      {pendientes.length > 0 && (
        <div className="border-b border-red-300 bg-red-50 px-4 py-2 print:hidden">
          <div className="mx-auto max-w-6xl text-sm font-medium text-red-800">
            <Link href="/admin/pendientes" className="underline decoration-red-400 underline-offset-2">
              ⚠️ {pendientes.length} tarea{pendientes.length === 1 ? "" : "s"} importante{pendientes.length === 1 ? "" : "s"} por hacer
              {pendientes.some((p) => p.prioridad === "urgente") ? " (hay urgentes de seguridad)" : ""} — ver lista
            </Link>
          </div>
        </div>
      )}
      {((escaladasPendientes ?? 0) > 0 ||
        (fallosRecientes ?? 0) > 0 ||
        (admin.rol === "admin" && (erroresSinResolver ?? 0) > 0) ||
        vacacionesPendientes > 0) && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 text-sm text-amber-900">
            {vacacionesPendientes > 0 && (
              <Link
                href="/admin/vacaciones"
                className="underline decoration-amber-500 underline-offset-2 hover:text-amber-950"
              >
                {vacacionesPendientes} solicitud
                {vacacionesPendientes === 1 ? "" : "es"} de vacaciones esperando
                tu aprobación
              </Link>
            )}
            {(escaladasPendientes ?? 0) > 0 && (
              <Link
                href="/admin/conversaciones"
                className="underline decoration-amber-500 underline-offset-2 hover:text-amber-950"
              >
                {escaladasPendientes} conversación
                {escaladasPendientes === 1 ? "" : "es"} de WhatsApp esperando tu
                respuesta
              </Link>
            )}
            {(fallosRecientes ?? 0) > 0 && (
              <Link
                href="/admin/conversaciones"
                className="underline decoration-amber-500 underline-offset-2 hover:text-amber-950"
              >
                {fallosRecientes} fallo{fallosRecientes === 1 ? "" : "s"} del
                asistente de IA en los últimos {DIAS_FALLOS_ASISTENTE} días
              </Link>
            )}
            {admin.rol === "admin" && (erroresSinResolver ?? 0) > 0 && (
              <Link
                href="/admin/errores"
                className="underline decoration-amber-500 underline-offset-2 hover:text-amber-950"
              >
                {erroresSinResolver} error{erroresSinResolver === 1 ? "" : "es"}{" "}
                del sistema sin revisar
              </Link>
            )}
          </div>
        </div>
      )}
      <main className="mx-auto max-w-6xl px-4 py-6 print:max-w-none print:p-0">{children}</main>
      <div className="print:hidden">
        <NuevaCitaRapida sedes={sedes ?? []} servicios={servicios ?? []} />
        <WhatsAppFlotante />
      </div>
    </div>
  );
}
