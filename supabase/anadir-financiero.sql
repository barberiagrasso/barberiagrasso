-- =====================================================================
-- Barbería Grasso — Pestaña "Financiero" (re-ejecutable)
-- =====================================================================
-- Gastos de cada sede, mes a mes, para que la pestaña Financiero pueda
-- calcular el resultado: facturación − IVA − comisiones − gastos. La
-- facturación y las comisiones salen solas de las citas; los gastos se
-- apuntan a mano, uno a uno, en el mes en que se pagan.
--
-- Solo AÑADE cosas nuevas (una tabla, una función y su política): no
-- cambia ninguna tabla existente. Se puede ejecutar más de una vez.
-- =====================================================================

-- ¿El usuario actual es el DUEÑO (rol "admin")? Distinto de is_admin(),
-- que también devuelve true para las cuentas de equipo (rol "barbero"):
-- los gastos del negocio no los debe poder leer un barbero.
create or replace function is_rol_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (select 1 from admins where id = auth.uid() and rol = 'admin');
$$;

create table if not exists fin_gastos (
  id uuid primary key default gen_random_uuid(),
  sede_id uuid not null references sedes(id) on delete cascade,
  -- Cuenta en el mes de esta fecha.
  fecha date not null,
  concepto text not null check (char_length(btrim(concepto)) between 1 and 120),
  -- Mismas categorías que el dashboard financiero anterior (grasso-saas):
  -- fijo = "Gasto Fijo", suscripcion = "Apps / Suscripciones",
  -- producto = "Productos Empresa", otro = "Otro".
  categoria text not null check (categoria in ('fijo', 'suscripcion', 'producto', 'otro')),
  importe_centimos integer not null check (importe_centimos > 0),
  notas text check (notas is null or char_length(notas) <= 500),
  -- ¿La factura lleva IVA? Ese IVA se recupera en el modelo 303 (se resta
  -- del IVA cobrado a los clientes para estimar lo que se paga cada
  -- trimestre). false para impuestos, seguros, etc.
  con_iva boolean not null default true,
  -- Quitado: deja de contar (se marca en vez de borrar la fila, para que
  -- quede rastro).
  borrado_at timestamptz,
  creado_por uuid references admins(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Por si la tabla se creó con una versión anterior de este archivo.
alter table fin_gastos add column if not exists con_iva boolean not null default true;

create index if not exists fin_gastos_sede_fecha_idx on fin_gastos (sede_id, fecha);

alter table fin_gastos enable row level security;

drop policy if exists "fin_gastos_rol_admin_all" on fin_gastos;
create policy "fin_gastos_rol_admin_all" on fin_gastos
  for all using (is_rol_admin()) with check (is_rol_admin());
