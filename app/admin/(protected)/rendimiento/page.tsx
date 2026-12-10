import { requireGestor } from "@/lib/adminAuth";
import RendimientoClient from "./RendimientoClient";

export const dynamic = "force-dynamic";

// GRASSO PERFORMANCE IA — el dueño (todas las sedes) y el encargado (solo
// la suya; lo filtra la API). Solo lectura: analiza y simula, pero nunca
// cambia horarios.
export default async function RendimientoPage() {
  const { admin } = await requireGestor();
  const esDueno = admin.rol === "admin";
  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-stone-900">Rendimiento</h1>
      <p className="mb-4 text-sm text-stone-500">
        Ocupación, productividad por hora y horarios más rentables de cada barbero, con un simulador para comparar
        horarios. Nada de esta pantalla cambia los horarios reales.
      </p>
      {/* Importar horarios y servicios: solo el dueño. */}
      {esDueno && (
        <>
          <a href="/admin/importar-horarios" className="mb-4 inline-block text-sm text-stone-700 underline">
            Pasar a la app los horarios de Booksy →
          </a>
          <a href="/admin/importar-servicios" className="mb-4 ml-4 inline-block text-sm text-stone-700 underline">
            Crear los servicios del cartel →
          </a>
        </>
      )}
      <RendimientoClient />
    </div>
  );
}
