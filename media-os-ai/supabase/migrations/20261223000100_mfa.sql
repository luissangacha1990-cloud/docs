-- =============================================================================
-- MFA (TOTP) obligatorio para quien lo ha activado.
-- Si un usuario tiene un factor verificado, su sesión sólo da acceso a los datos
-- de la organización cuando ha superado el segundo factor (JWT con aal = aal2).
-- Se aplica en app.is_member / app.has_role, que usan todas las políticas RLS
-- (tablas y Storage), así que una sesión aal1 robada no lee ni escribe nada.
-- =============================================================================

create or replace function app.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid())
          and f.status::text = 'verified'
      );
$$;

revoke execute on function app.mfa_satisfied() from public, anon;
grant execute on function app.mfa_satisfied() to authenticated, service_role;

create or replace function app.is_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.mfa_satisfied() and exists (
    select 1 from public.memberships m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create or replace function app.has_role(p_org uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.mfa_satisfied() and exists (
    select 1 from public.memberships m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;
