-- CHARLIE · esquema de la base de datos de usuarios (Supabase / PostgreSQL)
-- Versión 2026-12-15. Se ejecuta entero en el editor SQL de Supabase; es idempotente.
--
-- Qué resuelve, de la lista «Pendientes antes de subir la app a un servidor»:
--   2. El correo vive solo en auth.users. Las simulaciones y los reportes guardan un código aleatorio.
--   3. El esquema «analisis» expone solo el código y los datos, y solo de quien aceptó compartir.
--   5. Seguridad por fila (RLS) en todas las tablas: cada persona ve y escribe solo lo suyo.
--
-- Lo que este archivo NO puede resolver, y conviene tener presente (punto 4 de la lista):
--   quien administra el proyecto puede unir «perfiles.codigo» con «auth.users.email». Por eso esto es
--   seudonimización, no anonimización, y el dato sigue siendo personal. Solo el inicio de sesión anónimo
--   de Supabase (auth.users.is_anonymous = true) deja al usuario sin correo que cruzar.

create extension if not exists pgcrypto;

-- ───────────────────────────── perfiles: la única tabla que une persona y código ─────────────────────────────
create table if not exists public.perfiles (
  usuario    uuid primary key references auth.users (id) on delete cascade,
  codigo     uuid not null unique default gen_random_uuid(),
  comparte   boolean not null default false,          -- consentimiento explícito, apagado por defecto
  creado_en  timestamptz not null default now()
);

comment on table public.perfiles is
  'Une la cuenta con su código aleatorio. Es el único lugar donde existe esa unión.';
comment on column public.perfiles.comparte is
  'Consentimiento para que la simulación entre en las estadísticas. Apagado por defecto; el usuario lo enciende y lo apaga cuando quiera.';

-- ───────────────────────────── simulaciones y reportes: solo el código ─────────────────────────────
create table if not exists public.simulaciones (
  id            uuid primary key default gen_random_uuid(),
  codigo        uuid not null references public.perfiles (codigo) on delete cascade,
  creado_en     timestamptz not null default now(),
  version_motor text not null,
  titulo        text,
  escenario     jsonb not null default '{}'::jsonb,   -- paciente simulado, antecedentes, régimen
  resultados    jsonb not null default '{}'::jsonb,   -- Cmax, AUC, alertas, grados por órgano
  comparte      boolean not null default false        -- copia del consentimiento al momento de guardar
);

create table if not exists public.reportes (
  id          uuid primary key default gen_random_uuid(),
  codigo      uuid not null references public.perfiles (codigo) on delete cascade,
  simulacion  uuid references public.simulaciones (id) on delete cascade,
  creado_en   timestamptz not null default now(),
  tipo        text not null check (tipo in ('alerta', 'observacion', 'efecto_no_esperado')),
  texto       text not null,
  evidencia   text,                                   -- DOI, PMID o ficha técnica
  comparte    boolean not null default false
);

create index if not exists simulaciones_codigo_idx on public.simulaciones (codigo, creado_en desc);
create index if not exists reportes_codigo_idx     on public.reportes (codigo, creado_en desc);

-- ───────────────────────────── seguridad por fila ─────────────────────────────
-- mi_codigo() evita que cada política repita la consulta a perfiles.
create or replace function public.mi_codigo()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select codigo from public.perfiles where usuario = auth.uid() $$;

revoke all on function public.mi_codigo() from public;
grant execute on function public.mi_codigo() to authenticated;

alter table public.perfiles     enable row level security;
alter table public.simulaciones enable row level security;
alter table public.reportes     enable row level security;

-- Nadie entra sin sesión: no hay política para «anon» (el inicio anónimo de Supabase entrega una
-- sesión «authenticated», así que esos usuarios sí quedan cubiertos por las políticas de abajo).
drop policy if exists perfiles_propio on public.perfiles;
create policy perfiles_propio on public.perfiles
  for all to authenticated
  using (usuario = auth.uid())
  with check (usuario = auth.uid());

drop policy if exists simulaciones_propias on public.simulaciones;
create policy simulaciones_propias on public.simulaciones
  for all to authenticated
  using (codigo = public.mi_codigo())
  with check (codigo = public.mi_codigo());

drop policy if exists reportes_propios on public.reportes;
create policy reportes_propios on public.reportes
  for all to authenticated
  using (codigo = public.mi_codigo())
  with check (codigo = public.mi_codigo());

-- El perfil se crea solo al registrarse, para que nadie quede sin código.
create or replace function public.crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.perfiles (usuario) values (new.id) on conflict (usuario) do nothing;
  return new;
end;
$$;

drop trigger if exists crear_perfil_al_registrarse on auth.users;
create trigger crear_perfil_al_registrarse
  after insert on auth.users
  for each row execute function public.crear_perfil();

-- ───────────────────────────── vista de análisis ─────────────────────────────
-- Solo código y datos, y solo de quien aceptó compartir. Sin correo y sin el id de la cuenta.
create schema if not exists analisis;

create or replace view analisis.simulaciones
with (security_invoker = false) as
  select s.codigo, s.creado_en, s.version_motor, s.escenario, s.resultados
  from public.simulaciones s
  where s.comparte;

create or replace view analisis.reportes
with (security_invoker = false) as
  select r.codigo, r.creado_en, r.tipo, r.texto, r.evidencia, r.simulacion
  from public.reportes r
  where r.comparte;

comment on schema analisis is
  'Vistas sin correo ni id de cuenta, solo de quien aceptó compartir. Analizar y exportar desde aquí, nunca desde las tablas. Lo que se publique (Zenodo, un artículo) va agregado, sin filas individuales.';

-- La app nunca consulta este esquema: se usa desde el editor SQL del proyecto.
revoke all on schema analisis from anon, authenticated;
revoke all on all tables in schema analisis from anon, authenticated;

-- ───────────────────────────── exportar y borrar (derechos del usuario) ─────────────────────────────
-- Las dos funciones corren con la sesión del propio usuario; RLS sigue aplicando.
create or replace function public.exportar_mis_datos()
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'codigo',       public.mi_codigo(),
    'exportado_en', now(),
    'simulaciones', coalesce((select jsonb_agg(to_jsonb(s) - 'codigo') from public.simulaciones s), '[]'::jsonb),
    'reportes',     coalesce((select jsonb_agg(to_jsonb(r) - 'codigo') from public.reportes r), '[]'::jsonb)
  );
$$;

-- Borra las simulaciones y los reportes, y deja el perfil con el consentimiento apagado.
-- Para borrar también la cuenta y el correo hay que llamar a auth.admin.deleteUser desde el servidor.
create or replace function public.borrar_mis_datos()
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  delete from public.reportes;
  delete from public.simulaciones;
  update public.perfiles set comparte = false where usuario = auth.uid();
end;
$$;

grant execute on function public.exportar_mis_datos(), public.borrar_mis_datos() to authenticated;
