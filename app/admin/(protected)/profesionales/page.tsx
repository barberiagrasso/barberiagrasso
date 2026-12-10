import { requireGestor } from "@/lib/adminAuth";
import { filtrarSedesGestionadas } from "@/lib/nivelAcceso";
import { createAdminClient } from "@/lib/supabase/admin";
import ProfesionalesClient from "./ProfesionalesClient";

export const dynamic = "force-dynamic";

export default async function ProfesionalesPage() {
  // Dueño (todo) o encargado (solo los barberos y la sede suya).
  const { admin } = await requireGestor();
  const supabase = createAdminClient();
  const [{ data: sedes }, { data: servicios }] = await Promise.all([
    supabase.from("sedes").select("id, nombre").order("nombre"),
    supabase.from("servicios").select("id, nombre, categoria").eq("activo", true).order("nombre"),
  ]);

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-stone-900">Equipo</h1>
      <p className="mb-4 text-sm text-stone-500">
        Da de alta a un barbero, dile en qué sede(s) trabaja, qué servicios realiza y su horario
        semanal. Todo esto decide qué opciones ve el cliente al reservar.
      </p>
      <ProfesionalesClient
        sedes={filtrarSedesGestionadas(admin, sedes ?? [])}
        servicios={servicios ?? []}
        esDueno={admin.rol === "admin"}
      />
    </div>
  );
}
