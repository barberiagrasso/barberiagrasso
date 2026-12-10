# Seguridad de Barbería Grasso — informe de estado

Fecha: 01/12/2026 · Estado: fase 1 en producción desde el 02/12/2026 (rama `seguridad/endurecimiento` fusionada en main).
Estados: ✅ implementado y verificado · 🟡 implementado, pendiente de verificar en la versión de pruebas · ⏳ pendiente de implementar · — no aplica.

Importante: este informe no inventa resultados. No se ha podido probar contra la web real desde aquí (sin red), por eso lo nuevo está en 🟡 hasta que se compruebe en la versión de pruebas.

## Informe de noviembre (F-1 a F-4)

| ID | Hallazgo | Estado | Qué se hizo / qué falta |
|----|----------|--------|--------------------------|
| F-1 | Panel `/admin/login` público (Alta) | 🟡 parcial · ⏳ resto | Ya existía: límite de intentos por cuenta (8/15 min) y por IP (30/15 min), autorización comprobada en servidor en 72 de las 73 rutas `/api/admin/*` (la otra es el login). Nuevo: `noindex` y `no-store` en el panel. **Falta** el 2FA obligatorio (ver "Necesita tu intervención") y alerta de accesos sospechosos. |
| F-2 | CSP débil (Baja) | ✅ (10/12, comprobada en consola en clientes y panel) | CSP estricta añadida en modo *Report-Only* (no bloquea). Hay que comprobar en pruebas que no avisa de nada legítimo y luego pasarla a obligatoria. Sigue 'unsafe-inline' porque Next.js lo necesita sin nonces. |
| F-3 | Faltan COOP y COEP (Media) | 🟡 COOP/CORP · — COEP | COOP `same-origin` y CORP `same-site` añadidas. COEP `require-corp` no se activa: rompería las fotos de Supabase y Google. Decisión razonada, no omisión. |
| F-4 | Tecnología y dominio (Info.) | 🟡 cabecera · ⏳ dominio | `x-powered-by` desactivado. Dominio canónico: falta que David confirme si será `barberiagrasso.es` o `.vercel.app`; hasta entonces no se toca. |

## Revisión del código (hecha hoy, lectura)

- ✅ 72 de las 73 rutas de administración comprueban permisos en el servidor (la otra es el propio login, que tiene límite de intentos).
- ✅ Rutas de cliente (citas, perfil, reseñas, wallet) exigen sesión de cliente; cron exige secreto; WhatsApp exige firma.
- ✅ Todas las tablas del SQL tienen RLS activado.
- ✅ No hay `dangerouslySetInnerHTML` en el código (riesgo XSS bajo).
- ✅ Límite de peticiones en login, códigos, registro, reservas y asistente de IA.
- ✅ `npm audit --audit-level=high` ya corre en cada subida (CI).
- 🟡 Nuevo: Dependabot semanal y detección de secretos (gitleaks) en GitHub.
- ⏳ Las rutas públicas `/api/disponibilidad*`, `/api/profesionales`, `/api/portafolio` no tienen límite de peticiones (solo leen datos públicos; riesgo bajo, pero conviene limitarlas).
- 🟡 Registro de auditoría ampliado (02/12): ahora se anotan en `/admin/auditoria` la creación/edición de servicios y precios, tramos de comisión, equipo, saldo de clientes, tipos de bono, personal, productos y las exportaciones de clientes y de caja. Anota la petición autorizada (no el resultado). ⏳ Falta cubrir bonos/GrassoCoins manuales y campañas.
- 🟡 Alerta de fuerza bruta (02/12): si el login del panel se bloquea por exceso de intentos, queda un aviso `[SEGURIDAD]` en Errores del panel (llega al propietario por el aviso de fallos). ⏳ Falta alerta de acceso desde dispositivo nuevo (necesita 2FA/registro de dispositivos).
- ✅ Revisión IDOR: cancelar y reprogramar cita comprueban que la cita es del cliente con sesión.
- 🟡 Lista de espera valida el email en servidor.

## Necesita tu intervención (no puedo hacerlo yo)

1. **2FA del panel:** activar MFA (TOTP/passkeys) en el Supabase real (lo gestiona el amigo de FutAway). Después implemento la pantalla de alta y la exigencia en servidor.
2. **Claves pegadas en el chat (GitHub, Supabase service role, WhatsApp, Anthropic, CRON):** rotarlas. Siguen siendo un riesgo real.
3. **Hacer el repositorio privado** y activar *branch protection* en `main`.
4. **Ejecutar `supabase/seguridad-solo-dueno.sql`** y poner `WHATSAPP_APP_SECRET` y `CLIENTE_SESSION_SECRET` en Vercel (ya en PENDIENTES).
5. **Copias de seguridad:** hay un workflow `backup.yml`; comprobar que se ejecuta y probar una restauración. Activar las copias del propio Supabase.
6. **Firewall/WAF y DDoS:** Vercel incluye protección DDoS básica. El WAF con reglas por IP y el *Attack Challenge Mode* dependen del plan contratado; no activo nada que cueste sin tu permiso.
7. **Dominio canónico:** decidir `.es` o `.vercel.app`.

## Costes
Nada de lo hecho hoy tiene coste. Posibles costes futuros (solo con tu autorización): plan Vercel Pro para WAF/allowlist de IP, proveedor de email, Supabase Pro (copias diarias y PITR).

## Plan de mantenimiento
Semanal: revisar PRs de Dependabot. Mensual: revisar errores y accesos del panel, probar una restauración de copia. Trimestral: rotar claves y revisar permisos del equipo. En cada cambio grande: pasar `npm audit` y revisar cabeceras.
