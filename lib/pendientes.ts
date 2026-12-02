import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Tareas importantes que solo puede hacer alguien con acceso a Supabase,
// Vercel, Meta o GitHub (pedido de David, 22/11/2026: "que lo vea Diego
// cuando entre a trabajar"). Las que la app puede comprobar sola
// desaparecen al hacerse; las demás se quitan de aquí cuando estén hechas.
// Lista completa y detallada: docs/PENDIENTES.md.

export interface Pendiente {
  id: string;
  prioridad: "urgente" | "importante";
  titulo: string;
  porQue: string;
  como: string;
}

async function existeTabla(tabla: string): Promise<boolean> {
  const { error } = await createAdminClient().from(tabla).select("*", { head: true, count: "exact" }).limit(1);
  return !error;
}

export async function pendientesAbiertos(): Promise<Pendiente[]> {
  const [caja, personal, stock, portafolio] = await Promise.all([
    existeTabla("caja_dias"),
    existeTabla("personal_config"),
    existeTabla("producto_stock_sede"),
    existeTabla("portafolio_fotos"),
  ]);
  const { data: plantillaCodigo } = await createAdminClient()
    .from("plantillas_whatsapp")
    .select("id")
    .in("tipo", ["codigo_acceso", "recuperacion_password"])
    .eq("activa", true)
    .limit(1)
    .maybeSingle();
  const lista: (Pendiente | false)[] = [
    !plantillaCodigo && {
      id: "plantilla-codigo",
      prioridad: "urgente",
      titulo: "Crear y activar la plantilla de WhatsApp del código de acceso",
      porQue: "Sin ella ningún cliente que ya existía puede entrar a su perfil desde otro móvil: el código de 6 dígitos no se envía.",
      como: "Meta Business → Plantillas de WhatsApp → crear una de tipo Autenticación/Utilidad con el código como variable → esperar aprobación → en /admin/plantillas darla de alta con tipo codigo_acceso y marcarla activa.",
    },
    !process.env.NEXT_PUBLIC_WHATSAPP_ATENCION && {
      id: "whatsapp-atencion",
      prioridad: "importante",
      titulo: "Poner NEXT_PUBLIC_WHATSAPP_ATENCION en Vercel",
      porQue: "Es el número al que escribe un cliente cuando no le llega el código; lo atiende la IA. Sin él no sale el enlace de ayuda.",
      como: "Vercel → Settings → Environment Variables → NEXT_PUBLIC_WHATSAPP_ATENCION = número de WhatsApp de la barbería con prefijo y sin signos (ej. 34600111222) → volver a desplegar.",
    },
    {
      id: "mfa-admin",
      prioridad: "urgente",
      titulo: "Activar la verificación en dos pasos (2FA) para el panel",
      porQue: "Si alguien consigue la contraseña de un administrador entra a todos los datos de clientes y caja. Con 2FA, la contraseña sola no basta.",
      como: "Supabase → Authentication → Multi-Factor → activar TOTP. Después avisar a David para que se programe la pantalla de alta y se exija en el servidor. Cuando esté, quitar esta tarea.",
    },
    {
      id: "firewall-vercel",
      prioridad: "importante",
      titulo: "Activar el cortafuegos de Vercel y limitar peticiones",
      porQue: "Frena robots y ataques que saturan la web (ej. miles de peticiones al calendario o al login).",
      como: "Vercel → proyecto → Firewall → activar Bot Protection y crear una regla de límite (Rate Limit) para /api/* (p. ej. 100 por minuto por IP) y /admin/login (p. ej. 10 por minuto). Mirar si el plan lo incluye antes de activar nada de pago.",
    },
    {
      id: "proteger-main",
      prioridad: "importante",
      titulo: "Proteger la rama main y activar escaneo de secretos en GitHub",
      porQue: "Evita que alguien suba código sin revisar a producción y avisa si se cuelan claves.",
      como: "GitHub → Settings → Branches → Add rule para main (exigir que pase el CI) y Code security → activar Secret scanning y Push protection.",
    },
    {
      id: "copias-supabase",
      prioridad: "importante",
      titulo: "Comprobar copias de seguridad y probar una restauración",
      porQue: "Si se pierde o se corrompe la base de datos hay que poder recuperarla.",
      como: "Supabase → Database → Backups: ver que hay copias diarias (plan Pro) y comprobar que el workflow Backup de GitHub Actions termina en verde. Probar restaurar en un proyecto aparte.",
    },
    {
      id: "csp-obligatoria",
      prioridad: "importante",
      titulo: "Pasar la política de contenido (CSP) de 'informe' a obligatoria",
      porQue: "Ahora la CSP estricta solo avisa en la consola; cuando se compruebe que no bloquea nada legítimo, se hace obligatoria y protege de scripts inyectados.",
      como: "Abrir la web en el móvil y el ordenador, recorrer reservar, perfil, tienda, panel; mirar la consola del navegador (avisos 'Content Security Policy'). Si no hay avisos legítimos, pedir a David que la active.",
    },
    {
      id: "dominio-canonico",
      prioridad: "importante",
      titulo: "Decidir el dominio oficial (barberiagrasso.es o .vercel.app)",
      porQue: "La web dice un dominio en las redes y otro en producción; hay que unificarlo y tener certificado para el definitivo.",
      como: "Vercel → Settings → Domains → añadir barberiagrasso.es y marcarlo como principal; apuntar el DNS. Después avisar a David para ajustar enlaces.",
    },
    {
      id: "is-admin",
      prioridad: "urgente",
      titulo: "Ejecutar supabase/seguridad-solo-dueno.sql",
      porQue: "Ahora un barbero, con su usuario, podría leer o borrar los datos de todos los clientes directamente en la base de datos (riesgo de multa por protección de datos).",
      como: "Supabase → proyecto de la app → SQL Editor → pegar el archivo → Run. Cuando esté, quitar esta tarea de lib/pendientes.ts.",
    },
    !process.env.WHATSAPP_APP_SECRET && {
      id: "whatsapp-secret",
      prioridad: "urgente",
      titulo: "Poner WHATSAPP_APP_SECRET en Vercel",
      porQue: "Sin ella, alguien puede mandar mensajes falsos al bot haciéndose pasar por un cliente y cancelarle citas.",
      como: "Meta for Developers → la app de WhatsApp → Configuración → Básica → Clave secreta de la app. Copiarla en Vercel → Settings → Environment Variables y volver a desplegar.",
    },
    {
      id: "rotar-claves",
      prioridad: "urgente",
      titulo: "Cambiar las claves que se pegaron en el chat",
      porQue: "Se compartieron por chat al montar la app: service role de Supabase, token de WhatsApp, clave de Anthropic, token de GitHub y CRON_SECRET.",
      como: "Generar claves nuevas en cada servicio, ponerlas en Vercel (y CRON_SECRET también en GitHub → Secrets) y borrar las viejas. Cuando esté, quitar esta tarea de lib/pendientes.ts.",
    },
    !process.env.CLIENTE_SESSION_SECRET && {
      id: "sesion-secret",
      prioridad: "importante",
      titulo: "Poner CLIENTE_SESSION_SECRET en Vercel",
      porQue: "Firma la sesión de los clientes. Hoy usa la clave de Supabase; si se cambia esa clave, todos los clientes tendrían que volver a entrar.",
      como: "Inventar una frase larga al azar y añadirla en Vercel → Environment Variables.",
    },
    {
      id: "repo-privado",
      prioridad: "importante",
      titulo: "Poner el repositorio de GitHub en privado y activar Dependabot",
      porQue: "El código es público: cualquiera puede leerlo y buscar fallos.",
      como: "GitHub → barberiagrasso/barberiagrasso → Settings → Danger Zone → Change visibility → Private. Después Settings → Code security → activar Dependabot alerts. Cuando esté, quitar esta tarea de lib/pendientes.ts.",
    },
    !caja && {
      id: "sql-caja",
      prioridad: "importante",
      titulo: "Ejecutar supabase/anadir-cierre-caja.sql",
      porQue: "Sin esto no funciona Caja (apertura y cierre) ni el bloqueo de cobrar con la caja sin abrir.",
      como: "Supabase → SQL Editor → pegar el archivo → Run. Luego elegir el encargado de caja de cada sede en Finanzas → Caja.",
    },
    !personal && {
      id: "sql-personal",
      prioridad: "importante",
      titulo: "Ejecutar supabase/anadir-personal.sql",
      porQue: "Sin esto no se guardan los sueldos ni las metas de Personal.",
      como: "Supabase → SQL Editor → pegar el archivo → Run.",
    },
    !stock && {
      id: "sql-stock",
      prioridad: "importante",
      titulo: "Ejecutar supabase/anadir-stock-por-sede.sql",
      porQue: "Sin esto no funciona el stock por sede ni los encargados de stock.",
      como: "Supabase → SQL Editor → pegar el archivo → Run.",
    },
    !portafolio && {
      id: "sql-portafolio",
      prioridad: "importante",
      titulo: "Ejecutar supabase/anadir-portafolio-y-resenas.sql",
      porQue: "Sin esto no se pueden subir fotos al portafolio desde el panel.",
      como: "Supabase → SQL Editor → pegar el archivo → Run.",
    },
  ];
  return lista.filter((p): p is Pendiente => Boolean(p));
}
