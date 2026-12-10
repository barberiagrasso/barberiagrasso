-- Niveles de acceso al panel (10/12/2026).
--
-- Hasta ahora había dos: 'admin' (el dueño, acceso total) y 'barbero'
-- (lo suyo). Esto añade el nivel intermedio 'encargado': el día a día
-- de UNA sede (agenda, cierres, vacaciones, caja, stock, equipo y
-- clientes de esa sede). Las reglas están en lib/nivelAcceso.ts.
--
-- - admins.rol acepta ahora 'encargado'.
-- - admins.sede_id: de qué sede es encargado (solo se usa con
--   rol 'encargado'; un encargado sin sede funciona como barbero).
--
-- NO cambia la seguridad de la base de datos: is_admin() sigue siendo
-- solo el dueño (supabase/seguridad-solo-dueno.sql). El encargado
-- trabaja a través de la app, que comprueba sus permisos en el servidor.
--
-- Se puede ejecutar más de una vez sin romper nada.

-- 1) Quitar la regla vieja que solo dejaba 'admin' o 'barbero' (se creó
--    sin nombre fijo, así que se busca por su contenido).
do $$
declare
  restriccion record;
begin
  for restriccion in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'admins'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%rol%'
      and pg_get_constraintdef(con.oid) ilike '%barbero%'
  loop
    execute format('alter table public.admins drop constraint %I', restriccion.conname);
  end loop;
end $$;

-- 2) La regla nueva, con los tres niveles.
alter table admins
  add constraint admins_rol_check check (rol in ('admin', 'encargado', 'barbero'));

-- 3) De qué sede es encargado.
alter table admins add column if not exists sede_id uuid references sedes(id) on delete set null;

comment on column admins.rol is 'admin: acceso total (el dueño). encargado: el día a día de su sede (admins.sede_id). barbero: solo lo suyo.';
comment on column admins.sede_id is 'Solo para rol encargado: la sede que gestiona. Si se borra la sede queda en null y la cuenta pasa a funcionar como barbero.';
