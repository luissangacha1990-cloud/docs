-- =============================================================================
-- MEDIA OS AI — Migración 0002: seguridad (RLS, privilegios, reglas de negocio)
-- =============================================================================
-- Modelo:
--   * anon: sin acceso a ninguna tabla.
--   * authenticated: acceso filtrado por Row Level Security según membresía y rol.
--   * service_role (backend / worker): omite RLS. Nunca se expone al navegador.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Funciones auxiliares de autorización (SECURITY DEFINER, esquema privado)
-- -----------------------------------------------------------------------------
create or replace function app.is_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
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
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

-- true cuando la operación NO viene de un usuario final (service_role, postgres
-- o código de confianza dentro de una función SECURITY DEFINER).
create or replace function app.is_trusted_context()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user not in ('authenticated', 'anon');
$$;

grant usage on schema app to authenticated, service_role;
grant execute on function app.is_member(uuid), app.has_role(uuid, text[]), app.is_trusted_context() to authenticated, service_role;
revoke execute on function app.is_member(uuid), app.has_role(uuid, text[]) from public, anon;

-- -----------------------------------------------------------------------------
-- Privilegios explícitos (no depender de los privilegios por defecto)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all tables in schema public from authenticated;

grant select, update                         on public.organizations       to authenticated;
grant select, update                         on public.users               to authenticated;
grant select, insert, update, delete         on public.memberships         to authenticated;
grant select, insert, update, delete         on public.brands              to authenticated;
grant select, insert, update                 on public.brand_profiles      to authenticated;
grant select, update, delete                 on public.social_accounts     to authenticated;
grant select, insert, update, delete         on public.media_assets        to authenticated;
grant select                                 on public.media_variants      to authenticated;
grant select, insert, update, delete         on public.publications        to authenticated;
grant select, insert, update, delete         on public.publication_targets to authenticated;
grant select                                 on public.publication_jobs    to authenticated;
grant select                                 on public.publication_logs    to authenticated;
grant select, insert, update, delete         on public.editorial_calendar  to authenticated;
grant select                                 on public.ai_generations      to authenticated;
grant select                                 on public.analytics_snapshots to authenticated;
grant select, insert, update, delete         on public.revenue_records     to authenticated;
grant select, insert, update, delete         on public.expense_records     to authenticated;
grant select                                 on public.automation_runs     to authenticated;
grant select, update                         on public.notifications       to authenticated;
grant select                                 on public.audit_logs          to authenticated;
-- social_account_credentials: SIN privilegios para authenticated.

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- -----------------------------------------------------------------------------
-- Activar RLS en todas las tablas
-- -----------------------------------------------------------------------------
alter table public.organizations              enable row level security;
alter table public.users                      enable row level security;
alter table public.memberships                enable row level security;
alter table public.brands                     enable row level security;
alter table public.brand_profiles             enable row level security;
alter table public.social_accounts            enable row level security;
alter table public.social_account_credentials enable row level security;
alter table public.media_assets               enable row level security;
alter table public.media_variants             enable row level security;
alter table public.publications               enable row level security;
alter table public.publication_targets        enable row level security;
alter table public.publication_jobs           enable row level security;
alter table public.publication_logs           enable row level security;
alter table public.editorial_calendar         enable row level security;
alter table public.ai_generations             enable row level security;
alter table public.analytics_snapshots        enable row level security;
alter table public.revenue_records            enable row level security;
alter table public.expense_records            enable row level security;
alter table public.automation_runs            enable row level security;
alter table public.notifications              enable row level security;
alter table public.audit_logs                 enable row level security;

-- -----------------------------------------------------------------------------
-- Políticas
-- -----------------------------------------------------------------------------
-- organizations
create policy organizations_select on public.organizations for select to authenticated
  using (app.is_member(id));
create policy organizations_update on public.organizations for update to authenticated
  using (app.has_role(id, array['owner', 'administrator']))
  with check (app.has_role(id, array['owner', 'administrator']));

-- users: uno mismo o compañeros de organización
create policy users_select on public.users for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1 from public.memberships mine
      join public.memberships theirs on theirs.organization_id = mine.organization_id
      where mine.user_id = (select auth.uid()) and mine.status = 'active' and theirs.user_id = users.id
    )
  );
create policy users_update on public.users for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- memberships: lectura para miembros; gestión sólo propietario
create policy memberships_select on public.memberships for select to authenticated
  using (app.is_member(organization_id));
create policy memberships_insert on public.memberships for insert to authenticated
  with check (app.has_role(organization_id, array['owner']));
create policy memberships_update on public.memberships for update to authenticated
  using (app.has_role(organization_id, array['owner'])) with check (app.has_role(organization_id, array['owner']));
create policy memberships_delete on public.memberships for delete to authenticated
  using (app.has_role(organization_id, array['owner']));

-- brands
create policy brands_select on public.brands for select to authenticated
  using (app.is_member(organization_id));
create policy brands_insert on public.brands for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy brands_update on public.brands for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']))
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy brands_delete on public.brands for delete to authenticated
  using (app.has_role(organization_id, array['owner']));

-- brand_profiles
create policy brand_profiles_select on public.brand_profiles for select to authenticated
  using (app.is_member(organization_id));
create policy brand_profiles_insert on public.brand_profiles for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy brand_profiles_update on public.brand_profiles for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']))
  with check (app.has_role(organization_id, array['owner', 'administrator']));

-- social_accounts (las altas las hace el backend tras OAuth)
create policy social_accounts_select on public.social_accounts for select to authenticated
  using (app.is_member(organization_id));
create policy social_accounts_update on public.social_accounts for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']))
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy social_accounts_delete on public.social_accounts for delete to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));
-- social_account_credentials: sin políticas => inaccesible para authenticated.

-- media
create policy media_assets_select on public.media_assets for select to authenticated
  using (app.is_member(organization_id));
create policy media_assets_insert on public.media_assets for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor']));
create policy media_assets_update on public.media_assets for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator', 'editor']))
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor']));
create policy media_assets_delete on public.media_assets for delete to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));
create policy media_variants_select on public.media_variants for select to authenticated
  using (app.is_member(organization_id));

-- publications + targets
create policy publications_select on public.publications for select to authenticated
  using (app.is_member(organization_id));
create policy publications_insert on public.publications for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor']));
create policy publications_update on public.publications for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator', 'editor', 'approver']))
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor', 'approver']));
create policy publications_delete on public.publications for delete to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));

create policy publication_targets_select on public.publication_targets for select to authenticated
  using (app.is_member(organization_id));
create policy publication_targets_insert on public.publication_targets for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor']));
create policy publication_targets_update on public.publication_targets for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator', 'editor', 'approver']))
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor', 'approver']));
create policy publication_targets_delete on public.publication_targets for delete to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));

create policy publication_jobs_select on public.publication_jobs for select to authenticated
  using (app.is_member(organization_id));
create policy publication_logs_select on public.publication_logs for select to authenticated
  using (app.is_member(organization_id));

-- calendario
create policy editorial_calendar_select on public.editorial_calendar for select to authenticated
  using (app.is_member(organization_id));
create policy editorial_calendar_insert on public.editorial_calendar for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor']));
create policy editorial_calendar_update on public.editorial_calendar for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator', 'editor']))
  with check (app.has_role(organization_id, array['owner', 'administrator', 'editor']));
create policy editorial_calendar_delete on public.editorial_calendar for delete to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator', 'editor']));

-- IA y analítica (escritura sólo backend)
create policy ai_generations_select on public.ai_generations for select to authenticated
  using (app.is_member(organization_id));
create policy analytics_snapshots_select on public.analytics_snapshots for select to authenticated
  using (app.is_member(organization_id));

-- finanzas: lectura propietario/admin/analista; escritura propietario/admin
create policy revenue_select on public.revenue_records for select to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator', 'analyst']));
create policy revenue_insert on public.revenue_records for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy revenue_update on public.revenue_records for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']))
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy revenue_delete on public.revenue_records for delete to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));

create policy expense_select on public.expense_records for select to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator', 'analyst']));
create policy expense_insert on public.expense_records for insert to authenticated
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy expense_update on public.expense_records for update to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']))
  with check (app.has_role(organization_id, array['owner', 'administrator']));
create policy expense_delete on public.expense_records for delete to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));

-- automatizaciones
create policy automation_runs_select on public.automation_runs for select to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));

-- notificaciones: las propias o las generales de la organización
create policy notifications_select on public.notifications for select to authenticated
  using (app.is_member(organization_id) and (user_id is null or user_id = (select auth.uid())));
create policy notifications_update on public.notifications for update to authenticated
  using (app.is_member(organization_id) and (user_id is null or user_id = (select auth.uid())))
  with check (app.is_member(organization_id) and (user_id is null or user_id = (select auth.uid())));

-- auditoría: lectura propietario/admin
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (app.has_role(organization_id, array['owner', 'administrator']));

-- -----------------------------------------------------------------------------
-- Reglas de negocio aplicadas en la base de datos
-- -----------------------------------------------------------------------------

-- 1. Organizaciones: el usuario final no puede cambiar plan ni slug; el
--    interruptor de emergencia registra quién y cuándo.
create or replace function app.guard_organization_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not app.is_trusted_context() then
    if new.plan is distinct from old.plan then
      raise exception 'El plan sólo puede cambiarse desde el backend' using errcode = '42501';
    end if;
    if new.slug is distinct from old.slug then
      raise exception 'El identificador (slug) de la organización no puede modificarse' using errcode = '42501';
    end if;
  end if;
  if new.automations_paused is distinct from old.automations_paused then
    if new.automations_paused then
      new.automations_paused_at := now();
      new.automations_paused_by := (select auth.uid());
    else
      new.automations_paused_at := null;
      new.automations_paused_by := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger organizations_guard before update on public.organizations
  for each row execute function app.guard_organization_update();

-- 2. Usuarios: el email lo gestiona Supabase Auth, no el perfil.
create or replace function app.guard_user_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not app.is_trusted_context() and new.email is distinct from old.email then
    raise exception 'El email se cambia desde la autenticación, no desde el perfil' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger users_guard before update on public.users
  for each row execute function app.guard_user_update();

-- 3. Membresías: siempre debe quedar al menos un propietario activo.
create or replace function app.guard_last_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  remaining integer;
begin
  if old.role = 'owner' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active') then
    select count(*) into remaining
    from public.memberships
    where organization_id = old.organization_id
      and role = 'owner' and status = 'active' and id <> old.id;
    if remaining = 0 and exists (select 1 from public.organizations where id = old.organization_id) then
      raise exception 'La organización debe conservar al menos un propietario activo' using errcode = '23514';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger memberships_last_owner before update or delete on public.memberships
  for each row execute function app.guard_last_owner();

-- 4. Aprobación editorial: sólo owner/administrator/approver pueden aprobar o
--    programar. Un editor no puede autoaprobar su contenido.
create or replace function app.guard_publication_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  approval_states constant text[] := array['approved', 'scheduled'];
begin
  if app.is_trusted_context() then
    return new;
  end if;
  if new.status = any (approval_states)
     and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and not app.has_role(new.organization_id, array['owner', 'administrator', 'approver']) then
    raise exception 'Tu rol no permite aprobar ni programar publicaciones' using errcode = '42501';
  end if;
  -- Estados de ejecución: sólo los gestiona el motor de publicación (backend).
  if new.status in ('publishing', 'published')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    raise exception 'El estado % sólo lo asigna el motor de publicación', new.status using errcode = '42501';
  end if;
  if tg_table_name = 'publications' and new.status = 'approved'
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.approved_by := (select auth.uid());
    new.approved_at := now();
  end if;
  return new;
end;
$$;
create trigger publications_approval before insert or update on public.publications
  for each row execute function app.guard_publication_approval();
create trigger publication_targets_approval before insert or update on public.publication_targets
  for each row execute function app.guard_publication_approval();

-- 5. Auditoría inmutable.
create or replace function app.block_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La tabla % es de sólo inserción', tg_table_name using errcode = '42501';
end;
$$;
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function app.block_mutation();
-- publication_logs: authenticated no tiene privilegios de escritura; el borrado
-- en cascada al eliminar una organización debe seguir funcionando.
