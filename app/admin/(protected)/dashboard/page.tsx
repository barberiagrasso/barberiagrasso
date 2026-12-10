import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/adminAuth";
import { cargarDatosAgenda } from "@/lib/agenda";
import { sedesGestionadas } from "@/lib/nivelAcceso";
import AgendaClient from "./AgendaClient";
import { ResumenDia } from "./ResumenDia";

export const dynamic = "force-dynamic";

function hoyISO() {
  return new Date().toISOString().slice(0, 10);
}

export default async function DashboardPage() {
  const { admin } = await requireAdmin();
  const supabase = createAdminClient();
  const [{ data: sedesOrdenadas }, { data: servicios }] = await Promise.all([
    supabase.from("sedes").select("id, nombre, slug").order("nombre"),
    supabase.from("servicios").select("id, nombre, duracion_minutos, precio_centimos, categoria, color").order("nombre"),
  ]);

  // Se piden ya aquí, en el servidor, las citas del primer día que va a
  // pintar AgendaClient (hoy, la primera sede) — son justo los mismos
  // parámetros con los que arrancaría su primer fetch desde el
  // navegador. Así la Agenda no se ve vacía ("Cargando…") mientras
  // hidrata el JS del cliente: llega ya con datos. Si no hay ninguna
  // sede configurada, se deja vacío y AgendaClient no llega a pedir nada.
  //
  // El encargado arranca en SU sede (la pone la primera); en ella puede
  // mover citas y descansos y bloquear cualquier columna, como el dueño
  // (ver lib/nivelAcceso.ts). Las demás sedes las ve como un barbero.
  const gestionadas = sedesGestionadas(admin);
  const sedes = [...(sedesOrdenadas ?? [])].sort(
    (a, b) => Number(admin.sede_id === b.id) - Number(admin.sede_id === a.id),
  );
  const sedesQueGestiona = sedes.filter((s) => gestionadas === null || gestionadas.includes(s.id)).map((s) => s.id);
  const sedeInicialId = sedes[0]?.id;
  const fechaInicial = hoyISO();
  const datosIniciales = sedeInicialId
    ? await cargarDatosAgenda(supabase, { sedeId: sedeInicialId, fecha: fechaInicial, fechaFin: fechaInicial, rolAdmin: admin.rol })
    : null;

  return (
    <div>
      <h1 className="mb-1 hidden text-xl font-bold text-stone-900 sm:block">Agenda</h1>
      {datosIniciales && (
        <p className="mb-3 hidden text-xs text-stone-400 sm:block">
          Resumen de hoy en {sedes?.find((s) => s.id === sedeInicialId)?.nombre ?? "tu primera sede"}:
        </p>
      )}
      {datosIniciales && <ResumenDia citas={datosIniciales.citas} />}
      <AgendaClient
        sedes={sedes}
        servicios={servicios ?? []}
        sedesQueGestiona={sedesQueGestiona}
        esDueno={admin.rol === "admin"}
        profesionalIdPropio={admin.profesional_id}
        datosIniciales={datosIniciales}
      />
    </div>
  );
}
