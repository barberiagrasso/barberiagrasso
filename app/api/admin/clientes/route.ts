import { NextRequest, NextResponse } from "next/server";
import { requireGestorApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizarTelefono } from "@/lib/clientes";
import { puedeVerTelefonos } from "@/lib/telefono";

export const dynamic = "force-dynamic";

// Búsqueda de clientes para /admin/clientes: por nombre (contiene) o por
// teléfono (se normaliza igual que al reservar, para que buscar
// "612345678" encuentre al cliente aunque se guardara como "+34612345678").
// Sin "q", enseña los últimos clientes dados de alta.
export async function GET(request: NextRequest) {
  let admin;
  try {
    ({ admin } = await requireGestorApi()); // dueño o encargado: los clientes son de las dos sedes
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const supabase = createAdminClient();
  const puedeVerTelefono = puedeVerTelefonos(admin.rol);

  let consulta = supabase
    .from("clientes")
    .select("id, nombre, telefono, email, grassocoins, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (q) {
    // Un barbero no puede buscar por teléfono — le dejaría ir probando
    // dígitos hasta encontrar a alguien sin conocer ya su número. Se
    // trata siempre como búsqueda por nombre para esa cuenta.
    const pareceTelefono = puedeVerTelefono && /\d/.test(q);
    if (pareceTelefono) {
      consulta = consulta.ilike("telefono", `%${normalizarTelefono(q).replace(/^\+/, "")}%`);
    } else {
      consulta = consulta.ilike("nombre", `%${q}%`);
    }
  }

  const { data: clientes, error } = await consulta;
  if (error) return NextResponse.json({ error: "No se pudo buscar clientes." }, { status: 500 });

  const clientesParaElRol = puedeVerTelefono
    ? clientes ?? []
    : (clientes ?? []).map((c) => ({ ...c, telefono: null }));

  return NextResponse.json({ clientes: clientesParaElRol });
}
