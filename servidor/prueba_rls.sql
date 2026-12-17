-- Prueba del esquema de CHARLIE contra un PostgreSQL vacío.
-- Levanta un remedo mínimo de lo que Supabase pone (el esquema «auth», la función auth.uid() y los
-- roles anon y authenticated), carga servidor/esquema.sql y comprueba que la seguridad por fila
-- hace lo que dice. No toca ningún proyecto real.
--
--   psql -v ON_ERROR_STOP=1 -f servidor/prueba_rls.sql postgres
--
-- Cada control imprime «OK» o detiene la prueba con el error.

\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on

-- ── remedo de Supabase ─────────────────────────────────────────────────────────
create schema if not exists auth;
create table if not exists auth.users (
  id            uuid primary key default gen_random_uuid(),
  email         text unique,
  is_anonymous  boolean not null default false
);
create or replace function auth.uid() returns uuid
  language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
grant usage on schema auth to anon, authenticated;
-- Como un proyecto de Supabase creado desde el 30 de mayo de 2026: sin permisos automáticos sobre tablas nuevas.
-- Los permisos que la app necesita los tiene que dar servidor/esquema.sql.

\i servidor/esquema.sql

-- ── dos personas ───────────────────────────────────────────────────────────────
insert into auth.users (email) values ('ana@ejemplo.cl'), ('beto@ejemplo.cl');
insert into auth.users (email, is_anonymous) values (null, true);   -- inicio sin cuenta

create or replace function pg_temp.entrar(correo text) returns void language plpgsql security definer as $$
declare u uuid;
begin
  select id into u from auth.users where email = correo;
  perform set_config('request.jwt.claim.sub', u::text, false);
end $$;
create or replace function pg_temp.entrar_anonimo() returns void language plpgsql security definer as $$
declare u uuid;
begin
  select id into u from auth.users where is_anonymous order by id limit 1;
  perform set_config('request.jwt.claim.sub', u::text, false);
end $$;
create or replace function pg_temp.control(nombre text, ok boolean) returns void language plpgsql as $$
begin
  if ok then raise notice 'OK    %', nombre;
  else raise exception 'FALLA %', nombre;
  end if;
end $$;

-- el disparador creó un perfil por cuenta, con código propio
select pg_temp.control('cada cuenta tiene perfil y código', (select count(*) = 3 and count(distinct codigo) = 3 from public.perfiles));
select pg_temp.control('el consentimiento nace apagado', (select bool_and(not comparte) from public.perfiles));

-- ── Ana guarda y comparte ──────────────────────────────────────────────────────
set role authenticated;
select pg_temp.entrar('ana@ejemplo.cl');
update public.perfiles set comparte = true where usuario = auth.uid();
insert into public.simulaciones (codigo, version_motor, titulo, comparte)
  values (public.mi_codigo(), '1.0.0-rc.1', 'Vancomicina en ERC G3b', true);
insert into public.reportes (codigo, simulacion, tipo, texto, evidencia, comparte)
  select public.mi_codigo(), id, 'efecto_no_esperado', 'La Cmax sube más de lo esperado.', 'PMID 29088001', true
  from public.simulaciones limit 1;
select pg_temp.control('Ana ve su simulación', (select count(*) = 1 from public.simulaciones));

-- ── Beto guarda sin compartir y no ve lo de Ana ────────────────────────────────
select pg_temp.entrar('beto@ejemplo.cl');
insert into public.simulaciones (codigo, version_motor, titulo)
  values (public.mi_codigo(), '1.0.0-rc.1', 'Paracetamol · sobredosis');
select pg_temp.control('Beto ve solo la suya', (select count(*) = 1 and bool_and(titulo like 'Paracetamol%') from public.simulaciones));
select pg_temp.control('Beto no ve el perfil de Ana', (select count(*) = 1 from public.perfiles));
select pg_temp.control('Beto no ve los reportes de Ana', (select count(*) = 0 from public.reportes));

-- escribir con el código de otra persona queda bloqueado
reset role;
create temp table codigo_ajeno as select codigo from public.perfiles p join auth.users u on u.id = p.usuario where u.email = 'ana@ejemplo.cl';
set role authenticated;
select pg_temp.entrar('beto@ejemplo.cl');
do $$
begin
  insert into public.simulaciones (codigo, version_motor, titulo)
    select codigo, '1.0.0-rc.1', 'Robada' from codigo_ajeno;
  raise exception 'FALLA escribir con el código de otra persona debería fallar';
exception
  when insufficient_privilege then raise notice 'OK    no se puede escribir con el código de otra persona';
end $$;
select pg_temp.control('el intento no dejó rastro', (select count(*) = 0 from public.simulaciones where titulo = 'Robada'));

-- ── quien entra sin cuenta también queda cubierto ─────────────────────────────
select pg_temp.entrar_anonimo();
insert into public.simulaciones (codigo, version_motor, titulo)
  values (public.mi_codigo(), '1.0.0-rc.1', 'Paciente libre');
select pg_temp.control('el inicio sin cuenta guarda y ve solo lo suyo', (select count(*) = 1 and bool_and(titulo = 'Paciente libre') from public.simulaciones));

-- ── exportar y borrar ──────────────────────────────────────────────────────────
select pg_temp.entrar('ana@ejemplo.cl');
select pg_temp.control('exportar devuelve sus simulaciones y reportes',
  (select jsonb_array_length(public.exportar_mis_datos() -> 'simulaciones') = 1
      and jsonb_array_length(public.exportar_mis_datos() -> 'reportes') = 1));
select public.borrar_mis_datos();
select pg_temp.control('borrar deja a Ana sin filas y sin consentimiento',
  (select count(*) = 0 from public.simulaciones)
  and (select count(*) = 0 from public.reportes)
  and (select not comparte from public.perfiles where usuario = auth.uid()));
select pg_temp.entrar('beto@ejemplo.cl');
select pg_temp.control('borrar no tocó lo de Beto', (select count(*) = 1 from public.simulaciones));

-- ── la vista de análisis ───────────────────────────────────────────────────────
-- Lo que sigue lo hace el administrador desde el editor SQL, que no trae sesión de usuario.
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into public.simulaciones (codigo, version_motor, titulo, comparte)
  select codigo, '1.0.0-rc.1', 'Compartida', true from public.perfiles limit 1;
insert into public.simulaciones (codigo, version_motor, titulo, comparte)
  select codigo, '1.0.0-rc.1', 'Privada', false from public.perfiles limit 1;
select pg_temp.control('la vista solo trae lo compartido',
  (select count(*) = 1 from analisis.simulaciones));
select pg_temp.control('la vista no expone el id de la cuenta ni el correo',
  (select not exists (select 1 from information_schema.columns
     where table_schema = 'analisis' and column_name in ('usuario', 'email', 'id'))));
select pg_temp.control('la app no puede leer el esquema de análisis',
  (select not has_schema_privilege('authenticated', 'analisis', 'usage')));

-- ── lo que agregó la integración con la web (2026-12-16) ───────────────────────
set role authenticated;
select pg_temp.entrar('beto@ejemplo.cl');
insert into public.simulaciones (version_motor, titulo, comparte)
  values ('1.0.0-rc.6', 'Sin código y diciendo que comparte', true);
select pg_temp.control('el servidor pone el código de quien guarda',
  (select count(*) = 1 from public.simulaciones where titulo = 'Sin código y diciendo que comparte' and codigo = public.mi_codigo()));
select pg_temp.control('la app no puede marcar como compartido lo que la persona no aceptó compartir',
  (select bool_and(not comparte) from public.simulaciones where titulo = 'Sin código y diciendo que comparte'));
update public.perfiles set comparte = true where usuario = auth.uid();
insert into public.reportes (tipo, texto) values ('dato_tabla', 'La fila de ceftriaxona con calcio no cita la fuente.');
select pg_temp.control('con el consentimiento encendido, lo nuevo entra compartido y acepta el tipo «dato_tabla»',
  (select count(*) = 1 and bool_and(comparte) from public.reportes where tipo = 'dato_tabla'));

reset role;
create temp table beto_id as select id from auth.users where email = 'beto@ejemplo.cl';
grant select on beto_id to authenticated;
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
do $$
begin
  perform public.borrar_mi_cuenta();
  raise exception 'FALLA borrar la cuenta sin sesión debería fallar';
exception
  when insufficient_privilege then raise notice 'OK    sin sesión no se puede borrar ninguna cuenta';
end $$;
select pg_temp.entrar('beto@ejemplo.cl');
select public.borrar_mi_cuenta();
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.control('borrar la cuenta elimina el correo, el perfil, las simulaciones y los reportes',
  (select count(*) = 0 from auth.users where id in (select id from beto_id))
  and (select count(*) = 0 from public.perfiles where usuario in (select id from beto_id))
  and (select count(*) = 0 from public.reportes where tipo = 'dato_tabla'));
select pg_temp.control('borrar una cuenta no toca las demás',
  (select count(*) = 2 from auth.users));
select pg_temp.control('quien entra sin sesión no puede llamar a borrar la cuenta',
  (select not has_function_privilege('anon', 'public.borrar_mi_cuenta()', 'execute')));

-- ── permisos de la API (proyectos creados desde el 30 de mayo de 2026) ─────────
select pg_temp.control('el esquema da a la sesión los permisos que la app usa',
  has_table_privilege('authenticated', 'public.perfiles', 'select')
  and has_column_privilege('authenticated', 'public.perfiles', 'comparte', 'update')
  and has_table_privilege('authenticated', 'public.simulaciones', 'select, insert, delete')
  and has_table_privilege('authenticated', 'public.reportes', 'select, insert, delete'));
select pg_temp.control('sin sesión no hay permiso sobre ninguna tabla',
  not has_table_privilege('anon', 'public.perfiles', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'public.simulaciones', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'public.reportes', 'select, insert, update, delete'));
set role authenticated;
select pg_temp.entrar('ana@ejemplo.cl');
do $$
begin
  update public.perfiles set codigo = gen_random_uuid() where usuario = auth.uid();
  raise exception 'FALLA cambiar el propio código debería fallar';
exception
  when insufficient_privilege then raise notice 'OK    nadie puede cambiar su propio código';
end $$;
reset role;

-- ── latido ────────────────────────────────────────────────────────────────────
set role anon;
select pg_temp.control('sin sesión se puede llamar al latido y responde la hora', public.latido() is not null);
reset role;
select pg_temp.control('el latido es la única función que se abre sin sesión',
  has_function_privilege('anon', 'public.latido()', 'execute')
  and not has_function_privilege('anon', 'public.exportar_mis_datos()', 'execute')
  and not has_function_privilege('anon', 'public.borrar_mis_datos()', 'execute')
  and not has_function_privilege('anon', 'public.mi_codigo()', 'execute'));

-- ── sin sesión no se ve nada ───────────────────────────────────────────────────
set role authenticated;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.control('sin sesión no se ve ninguna fila',
  (select count(*) = 0 from public.simulaciones) and (select count(*) = 0 from public.perfiles));
reset role;

\echo 'RESULTADO: todos los controles aprobados'
