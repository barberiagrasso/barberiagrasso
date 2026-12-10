import { registrarAuditoria } from "@/lib/auditoria";
import { NextRequest, NextResponse } from "next/server";
import { requireRolAdminApi, NoAutorizadoError } from "@/lib/adminApiAuth";
import { gestorDeProfesionalApi } from "@/lib/nivelAccesoServidor";
import { ROLES, normalizarRol, type Rol } from "@/lib/nivelAcceso";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailSinteticoParaUsuarioEquipo, usuarioDesdeNombreProfesional } from "@/lib/usuarioEquipo";
import { registrarError } from "@/lib/errorLog";

export const dynamic = "force-dynamic";

// Contraseña con la que se crea (o se resetea) cualquier cuenta de
// equipo — el panel obliga a cambiarla en el siguiente inicio de sesión
// (debe_cambiar_password), así que no hace falta que sea distinta cada
// vez. Supabase exige un mínimo de 6 caracteres en las contraseñas
// creadas por su API de administración (auth.admin.createUser /
// updateUserById le devuelve un AuthWeakPasswordError si son más
// cortas), así que no puede ser más corta que eso.
const PASSWORD_POR_DEFECTO = "123456";

/**
 * Da de alta el acceso al panel de un barbero (o, si ya lo tenía, se lo
 * restablece a la contraseña por defecto y le vuelve a exigir que la
 * cambie). Lo puede hacer el dueño con cualquiera, y el encargado solo
 * con los barberos de su sede — nunca otro barbero.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const profesionalId = typeof body?.profesionalId === "string" ? body.profesionalId : "";
  if (!profesionalId) {
    return NextResponse.json({ error: "Falta el profesional." }, { status: 400 });
  }

  const acceso = await gestorDeProfesionalApi(profesionalId);
  if (acceso.respuesta) return acceso.respuesta;
  const adminAud = acceso.admin;
  await registrarAuditoria({ adminId: adminAud.id, adminNombre: adminAud.nombre ?? "—", accion: "gestionar_equipo", entidad: "equipo", detalle: { nota: "petición autorizada", profesionalId } });

  const admin = createAdminClient();

  const { data: profesional } = await admin.from("profesionales").select("id, nombre").eq("id", profesionalId).maybeSingle();
  if (!profesional) {
    return NextResponse.json({ error: "Profesional no encontrado." }, { status: 404 });
  }

  const { data: cuentaExistente } = await admin
    .from("admins")
    .select("*")
    .eq("profesional_id", profesionalId)
    .maybeSingle();

  // El encargado solo restablece cuentas de barbero: si pudiera resetear
  // la contraseña del dueño o de otro encargado, podría entrar como ellos.
  if (
    cuentaExistente &&
    adminAud.rol !== "admin" &&
    normalizarRol(cuentaExistente.rol, cuentaExistente.sede_id) !== "barbero"
  ) {
    return NextResponse.json(
      { error: "Esa cuenta tiene más nivel que la de un barbero: solo el dueño puede restablecerla." },
      { status: 403 },
    );
  }

  // Ya tenía acceso: no se crea una cuenta nueva, se le resetea la
  // contraseña a la de por defecto y se le vuelve a exigir cambiarla —
  // sirve tanto para "se le ha olvidado" como para renovar el acceso.
  if (cuentaExistente) {
    const { error: errorPassword } = await admin.auth.admin.updateUserById(cuentaExistente.id, {
      password: PASSWORD_POR_DEFECTO,
    });
    if (errorPassword) {
      await registrarError({
        origen: "servidor",
        mensaje: `No se pudo restablecer el acceso de ${profesional.nombre}.`,
        detalle: errorPassword,
      });
      return NextResponse.json({ error: "No se pudo restablecer el acceso." }, { status: 500 });
    }
    await admin.from("admins").update({ debe_cambiar_password: true }).eq("id", cuentaExistente.id);
    return NextResponse.json({
      ok: true,
      reseteado: true,
      usuario: cuentaExistente.usuario,
      passwordTemporal: PASSWORD_POR_DEFECTO,
    });
  }

  // Cuenta nueva: genera un usuario a partir del nombre, y si ya existe
  // (dos profesionales que generarían el mismo usuario base) le añade un
  // número detrás hasta que sea único.
  const { data: usuariosExistentes } = await admin.from("admins").select("usuario");
  const yaUsados = new Set((usuariosExistentes ?? []).map((a) => a.usuario).filter(Boolean));
  const base = usuarioDesdeNombreProfesional(profesional.nombre);
  let usuario = base;
  let sufijo = 2;
  while (yaUsados.has(usuario)) {
    usuario = usuarioDesdeNombreProfesional(profesional.nombre, sufijo);
    sufijo++;
  }

  const { data: nuevoUsuario, error: errorAuth } = await admin.auth.admin.createUser({
    email: emailSinteticoParaUsuarioEquipo(usuario),
    password: PASSWORD_POR_DEFECTO,
    email_confirm: true,
    user_metadata: { nombre: profesional.nombre, rol: "barbero" },
  });

  if (errorAuth || !nuevoUsuario?.user) {
    await registrarError({
      origen: "servidor",
      mensaje: `No se pudo crear el acceso de ${profesional.nombre}.`,
      detalle: errorAuth,
    });
    return NextResponse.json({ error: "No se pudo crear el acceso." }, { status: 500 });
  }

  const { error: errorFicha } = await admin.from("admins").insert({
    id: nuevoUsuario.user.id,
    nombre: profesional.nombre,
    usuario,
    rol: "barbero",
    profesional_id: profesionalId,
    debe_cambiar_password: true,
  });

  if (errorFicha) {
    // No dejar un usuario de Auth huérfano sin ficha de admins enlazada.
    await admin.auth.admin.deleteUser(nuevoUsuario.user.id);
    await registrarError({
      origen: "servidor",
      mensaje: `No se pudo completar el acceso de ${profesional.nombre}.`,
      detalle: errorFicha,
    });
    return NextResponse.json({ error: "No se pudo crear el acceso." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, reseteado: false, usuario, passwordTemporal: PASSWORD_POR_DEFECTO });
}

/**
 * Cambia el nivel de acceso de la cuenta del panel de un barbero:
 * "barbero" (lo básico), "encargado" (el día a día de UNA sede) o
 * "admin" (acceso total). Solo el dueño (rol "admin"), y nunca sobre su
 * propia cuenta — así no puede quitarse el acceso total por error y
 * quedarse sin nadie que gestione el panel.
 */
export async function PATCH(request: NextRequest) {
  let yo;
  try {
    ({ admin: yo } = await requireRolAdminApi());
  } catch (err) {
    if (err instanceof NoAutorizadoError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const body = await request.json().catch(() => null);
  const profesionalId = typeof body?.profesionalId === "string" ? body.profesionalId : "";
  const rol = body?.rol as Rol;
  const sedeId = typeof body?.sedeId === "string" && body.sedeId ? body.sedeId : null;
  if (!profesionalId || !ROLES.includes(rol)) {
    return NextResponse.json({ error: "Faltan datos." }, { status: 400 });
  }
  if (rol === "encargado" && !sedeId) {
    return NextResponse.json({ error: "Elige de qué sede es encargado." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: cuenta } = await admin.from("admins").select("id, nombre").eq("profesional_id", profesionalId).maybeSingle();
  if (!cuenta) {
    return NextResponse.json({ error: "Primero crea su acceso al panel." }, { status: 400 });
  }
  if (cuenta.id === yo.id) {
    return NextResponse.json({ error: "No puedes cambiar el nivel de tu propia cuenta." }, { status: 400 });
  }
  if (sedeId) {
    const { data: sede } = await admin.from("sedes").select("id").eq("id", sedeId).maybeSingle();
    if (!sede) return NextResponse.json({ error: "Sede no encontrada." }, { status: 400 });
  }

  const { error } = await admin
    .from("admins")
    .update({ rol, sede_id: rol === "encargado" ? sedeId : null })
    .eq("id", cuenta.id);
  if (error) {
    await registrarError({
      origen: "servidor",
      mensaje: `No se pudo cambiar el nivel de acceso de ${cuenta.nombre ?? "una cuenta"}.`,
      detalle: error,
    });
    return NextResponse.json(
      { error: "No se pudo cambiar el nivel. ¿Se ejecutó supabase/anadir-nivel-encargado.sql?" },
      { status: 500 },
    );
  }

  await registrarAuditoria({
    adminId: yo.id,
    adminNombre: yo.nombre ?? "—",
    accion: "cambiar_nivel_acceso",
    entidad: "equipo",
    detalle: { profesionalId, cuentaId: cuenta.id, rol, sedeId: rol === "encargado" ? sedeId : null },
  });
  return NextResponse.json({ ok: true });
}
