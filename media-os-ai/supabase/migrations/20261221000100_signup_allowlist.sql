-- =============================================================================
-- MEDIA OS AI — Migración: registro cerrado por lista de emails autorizados
-- -----------------------------------------------------------------------------
-- La plataforma es privada. Además del ajuste "Allow new users to sign up" del
-- panel de Supabase, la base de datos rechaza cualquier cuenta nueva creada por
-- el servicio de Auth (rol supabase_auth_admin: registro público, invitaciones,
-- "Add user" del panel, magic links, inicios anónimos) cuyo email no esté en
-- app.signup_allowlist. Así, aunque el registro público quede activado por
-- error, nadie ajeno puede crearse una cuenta.
--
-- Autorizar un email (SQL Editor, como propietario del proyecto):
--   insert into app.signup_allowlist (email) values ('persona@ejemplo.com');
-- =============================================================================

create table app.signup_allowlist (
  email       text primary key check (email = lower(email) and position('@' in email) > 1),
  note        text,
  created_at  timestamptz not null default now()
);
comment on table app.signup_allowlist is 'Emails autorizados a tener cuenta. Sin entrada aquí, Auth no puede crear el usuario.';

alter table app.signup_allowlist enable row level security;
revoke all on app.signup_allowlist from public, anon, authenticated;
grant all on app.signup_allowlist to service_role;

create or replace function app.enforce_signup_allowlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Sólo se aplica a las altas que hace el servicio de Auth. Las migraciones,
  -- las pruebas y el SQL Editor (rol postgres) no se ven afectados.
  if session_user = 'supabase_auth_admin'
     and not exists (
       select 1 from app.signup_allowlist where email = lower(coalesce(new.email, ''))
     ) then
    raise exception 'Registro cerrado: este email no está autorizado' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function app.enforce_signup_allowlist() from public, anon, authenticated;

create trigger enforce_signup_allowlist before insert on auth.users
  for each row execute function app.enforce_signup_allowlist();
