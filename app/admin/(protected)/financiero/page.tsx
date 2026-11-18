import { requireRolAdmin } from "@/lib/adminAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import FinancieroClient from "./FinancieroClient";

export const dynamic = "force-dynamic";

// Resultado del mes de cada barbería: facturación − IVA − comisiones −
// gastos. Solo el dueño (rol "admin"); ver lib/financiero.ts.
export default async function FinancieroPage() {
  await requireRolAdmin();
  const supabase = createAdminClient();
  const { data: sedes } = await supabase.from("sedes").select("id, nombre").eq("activo", true).order("nombre");

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-stone-900">Financiero</h1>
      <p className="mb-4 text-sm text-stone-500">
        Lo que gana cada barbería cada mes. La facturación y las comisiones salen solas de las citas cobradas; solo los gastos se apuntan a mano, mes a mes.
      </p>
      <FinancieroClient sedes={sedes ?? []} />
    </div>
  );
}
