-- =============================================================================
-- Fase 4: distribución.
--  * Conexión/desconexión de cuentas sociales (tokens ya cifrados por el servidor).
--  * Crear publicación con destinos, programar, cancelar, reintentar, marcar publicada.
--  * Transiciones de estado aplicadas en la base de datos (espejo de @media-os/core).
--  * Estado agregado de la publicación a partir de sus destinos.
-- La ejecución (subir a YouTube) la hace el worker con su propia conexión.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Transiciones permitidas (mismo grafo que packages/core/src/publication-status.ts)
-- -----------------------------------------------------------------------------
create or replace function app.publication_transition_allowed(p_from text, p_to text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_from = p_to or p_to = any (case p_from
    when 'draft'                  then array['processing', 'pending_review', 'cancelled']
    when 'processing'             then array['draft', 'pending_review', 'failed', 'cancelled']
    when 'pending_review'         then array['draft', 'approved', 'cancelled']
    when 'approved'               then array['scheduled', 'publishing', 'draft', 'cancelled']
    when 'scheduled'              then array['publishing', 'approved', 'cancelled', 'manual_action_required']
    when 'publishing'             then array['published', 'failed', 'manual_action_required']
    when 'published'              then array[]::text[]
    when 'failed'                 then array['scheduled', 'publishing', 'cancelled', 'manual_action_required']
    when 'cancelled'              then array[]::text[]
    when 'manual_action_required' then array['scheduled', 'published', 'cancelled']
    else array[]::text[]
  end);
$$;

create or replace function app.guard_publication_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_trusted_context() then
    return new;
  end if;
  if new.status is distinct from old.status
     and not app.publication_transition_allowed(old.status, new.status) then
    raise exception 'Transición no permitida: % → %', old.status, new.status using errcode = '22023';
  end if;
  if tg_table_name = 'publication_targets' then
    -- Un destino programado o ya en marcha no se edita: hay que cancelarlo antes.
    if old.status in ('scheduled', 'publishing', 'published')
       and (new.title, new.description, new.hashtags, new.settings, new.media_variant_id, new.social_account_id)
           is distinct from
           (old.title, old.description, old.hashtags, old.settings, old.media_variant_id, old.social_account_id) then
      raise exception 'Este destino ya está programado o publicado: cancélalo antes de editarlo' using errcode = '22023';
    end if;
    -- Los campos que escribe el motor no los cambia un usuario.
    if (new.external_id, new.external_url, new.published_at, new.attempt_count, new.idempotency_key)
       is distinct from
       (old.external_id, old.external_url, old.published_at, old.attempt_count, old.idempotency_key) then
      raise exception 'Campos reservados al motor de publicación' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger publications_transition before update on public.publications
  for each row execute function app.guard_publication_transition();
create trigger publication_targets_transition before update on public.publication_targets
  for each row execute function app.guard_publication_transition();

-- -----------------------------------------------------------------------------
-- Estado agregado de una publicación
-- -----------------------------------------------------------------------------
create or replace function app.refresh_publication_status(p_publication uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_new text;
  s record;
begin
  select status into v_status from public.publications where id = p_publication for update;
  if v_status is null then return null; end if;

  select count(*) as total,
         count(*) filter (where status = 'published') as published,
         count(*) filter (where status = 'publishing') as publishing,
         count(*) filter (where status = 'failed') as failed,
         count(*) filter (where status = 'manual_action_required') as manual,
         count(*) filter (where status = 'scheduled') as scheduled,
         count(*) filter (where status = 'cancelled') as cancelled
    into s
    from public.publication_targets where publication_id = p_publication;

  v_new := case
    when s.total = 0 then v_status
    when s.publishing > 0 then 'publishing'
    when s.failed > 0 then 'failed'
    when s.manual > 0 then 'manual_action_required'
    when s.scheduled > 0 then 'scheduled'
    when s.published > 0 and s.published + s.cancelled = s.total then 'published'
    when s.cancelled = s.total then 'cancelled'
    else v_status
  end;

  if v_new is distinct from v_status then
    update public.publications set status = v_new where id = p_publication;
  end if;
  return v_new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Cuentas sociales
-- -----------------------------------------------------------------------------
create or replace function public.connect_social_account(
  p_org uuid,
  p_brand uuid,
  p_platform text,
  p_external_id text,
  p_display_name text,
  p_handle text,
  p_avatar_url text,
  p_scopes text[],
  p_expires_at timestamptz,
  p_access_ciphertext text,
  p_refresh_ciphertext text,
  p_key_version integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not app.has_role(p_org, array['owner', 'administrator']) then
    raise exception 'Sólo propietario o administrador pueden conectar cuentas' using errcode = '42501';
  end if;
  if coalesce(p_access_ciphertext, '') !~ '^v[0-9]+\.' then
    raise exception 'El token debe llegar cifrado' using errcode = '22023';
  end if;
  if p_refresh_ciphertext is not null and p_refresh_ciphertext !~ '^v[0-9]+\.' then
    raise exception 'El token debe llegar cifrado' using errcode = '22023';
  end if;

  insert into public.social_accounts as sa (
    organization_id, brand_id, platform, external_account_id, display_name, handle, avatar_url,
    status, scopes, token_expires_at, last_error, connected_by
  ) values (
    p_org, p_brand, p_platform, p_external_id, p_display_name, p_handle, p_avatar_url,
    'connected', coalesce(p_scopes, '{}'), p_expires_at, null, (select auth.uid())
  )
  on conflict (organization_id, platform, external_account_id) do update
    set brand_id = excluded.brand_id,
        display_name = excluded.display_name,
        handle = excluded.handle,
        avatar_url = excluded.avatar_url,
        status = 'connected',
        scopes = excluded.scopes,
        token_expires_at = excluded.token_expires_at,
        last_error = null,
        connected_by = excluded.connected_by
  returning sa.id into v_id;

  insert into public.social_account_credentials as c (
    social_account_id, organization_id, access_token_ciphertext, refresh_token_ciphertext, key_version
  ) values (v_id, p_org, p_access_ciphertext, p_refresh_ciphertext, coalesce(p_key_version, 1))
  on conflict (social_account_id) do update
    set access_token_ciphertext = excluded.access_token_ciphertext,
        -- Google no siempre reenvía el refresh token: conservar el anterior.
        refresh_token_ciphertext = coalesce(excluded.refresh_token_ciphertext, c.refresh_token_ciphertext),
        key_version = excluded.key_version,
        updated_at = now();

  if not exists (
    select 1 from public.social_account_credentials where social_account_id = v_id and refresh_token_ciphertext is not null
  ) then
    update public.social_accounts
       set status = 'error', last_error = 'Google no entregó un token de renovación: desconecta y vuelve a conectar'
     where id = v_id;
  end if;
  return v_id;
end;
$$;

-- Borra las credenciales y devuelve los tokens cifrados para revocarlos en la plataforma.
create or replace function public.disconnect_social_account(p_account uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_tokens jsonb;
begin
  select organization_id into v_org from public.social_accounts where id = p_account;
  if v_org is null or not app.has_role(v_org, array['owner', 'administrator']) then
    raise exception 'Cuenta no encontrada o sin permiso' using errcode = '42501';
  end if;
  delete from public.social_account_credentials
   where social_account_id = p_account
   returning jsonb_build_object('access', access_token_ciphertext, 'refresh', refresh_token_ciphertext)
   into v_tokens;
  update public.social_accounts set status = 'revoked', token_expires_at = null where id = p_account;
  return coalesce(v_tokens, '{}'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- Publicaciones
-- -----------------------------------------------------------------------------
-- p_targets: [{platform, social_account_id?, title, description?, hashtags?, settings?, media_variant_id?}]
create or replace function public.create_publication(
  p_org uuid,
  p_brand uuid,
  p_title text,
  p_notes text,
  p_source_asset uuid,
  p_scheduled_at timestamptz,
  p_targets jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_asset record;
  t jsonb;
  v_account uuid;
begin
  if jsonb_typeof(p_targets) <> 'array' or jsonb_array_length(p_targets) = 0 then
    raise exception 'Elige al menos una red' using errcode = '22023';
  end if;
  if p_source_asset is not null then
    select brand_id, kind, status into v_asset from public.media_assets
     where id = p_source_asset and organization_id = p_org;
    if v_asset is null then raise exception 'Archivo no encontrado' using errcode = '22023'; end if;
    if v_asset.brand_id <> p_brand then raise exception 'El archivo pertenece a otra marca' using errcode = '22023'; end if;
    if v_asset.kind <> 'video' or v_asset.status <> 'ready' then
      raise exception 'El archivo debe ser un video listo' using errcode = '22023';
    end if;
  end if;

  insert into public.publications (organization_id, brand_id, title, notes, source_asset_id, scheduled_at, created_by)
  values (p_org, p_brand, p_title, nullif(p_notes, ''), p_source_asset, p_scheduled_at, (select auth.uid()))
  returning id into v_id;

  for t in select * from jsonb_array_elements(p_targets) loop
    v_account := nullif(t ->> 'social_account_id', '')::uuid;
    if v_account is not null and not exists (
      select 1 from public.social_accounts
       where id = v_account and organization_id = p_org and brand_id = p_brand and platform = t ->> 'platform'
    ) then
      raise exception 'La cuenta elegida no corresponde a la marca o a la red' using errcode = '22023';
    end if;
    insert into public.publication_targets (
      organization_id, publication_id, platform, social_account_id, title, description, hashtags,
      settings, media_variant_id, scheduled_at
    ) values (
      p_org, v_id, t ->> 'platform', v_account, nullif(t ->> 'title', ''), nullif(t ->> 'description', ''),
      coalesce(array(select jsonb_array_elements_text(coalesce(t -> 'hashtags', '[]'::jsonb))), '{}'),
      coalesce(t -> 'settings', '{}'::jsonb), nullif(t ->> 'media_variant_id', '')::uuid, p_scheduled_at
    );
  end loop;
  return v_id;
end;
$$;

-- Programa una publicación aprobada (o reprograma). Crea/reactiva un trabajo por destino.
create or replace function public.schedule_publication(p_publication uuid, p_at timestamptz default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pub record;
  v_at timestamptz;
  t record;
begin
  select * into v_pub from public.publications where id = p_publication for update;
  if v_pub is null or not app.has_role(v_pub.organization_id, array['owner', 'administrator', 'approver']) then
    raise exception 'Publicación no encontrada o sin permiso para programar' using errcode = '42501';
  end if;
  if v_pub.status not in ('approved', 'scheduled') then
    raise exception 'Sólo se programan publicaciones aprobadas (estado actual: %)', v_pub.status using errcode = '22023';
  end if;
  if v_pub.source_asset_id is null then
    raise exception 'La publicación no tiene video' using errcode = '22023';
  end if;
  v_at := greatest(coalesce(p_at, v_pub.scheduled_at, now()), now());
  if p_at is not null and p_at < now() - interval '5 minutes' then
    raise exception 'La fecha ya pasó' using errcode = '22023';
  end if;

  update public.publications
     set status = 'scheduled', scheduled_at = v_at,
         approved_by = coalesce(approved_by, (select auth.uid())), approved_at = coalesce(approved_at, now())
   where id = p_publication;

  for t in
    select id, organization_id, idempotency_key from public.publication_targets
     where publication_id = p_publication and status in ('draft', 'pending_review', 'approved', 'scheduled')
  loop
    update public.publication_targets set status = 'scheduled', scheduled_at = v_at, last_error = null where id = t.id;
    insert into public.publication_jobs as j (organization_id, target_id, kind, run_at, idempotency_key)
    values (t.organization_id, t.id, 'publish', v_at, t.idempotency_key || ':publish')
    on conflict (idempotency_key) do update
      set status = 'queued', run_at = excluded.run_at, attempt = 0, last_error = null,
          locked_at = null, locked_by = null, finished_at = null
      where j.status in ('queued', 'failed', 'cancelled');
    insert into public.publication_logs (organization_id, target_id, event, message)
    values (t.organization_id, t.id, 'scheduled', 'Programada para ' || v_at::text);
  end loop;
  return v_at;
end;
$$;

create or replace function public.cancel_publication(p_publication uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.publications where id = p_publication for update;
  if v_org is null or not app.has_role(v_org, array['owner', 'administrator', 'editor', 'approver']) then
    raise exception 'Publicación no encontrada o sin permiso' using errcode = '42501';
  end if;
  if exists (select 1 from public.publication_targets where publication_id = p_publication and status = 'publishing') then
    raise exception 'Hay un destino publicándose ahora mismo; espera a que termine' using errcode = '22023';
  end if;
  update public.publication_jobs j set status = 'cancelled', finished_at = now()
    from public.publication_targets t
   where j.target_id = t.id and t.publication_id = p_publication and j.status = 'queued';
  insert into public.publication_logs (organization_id, target_id, event, message)
  select organization_id, id, 'cancelled', 'Cancelada por un usuario'
    from public.publication_targets
   where publication_id = p_publication and status not in ('published', 'cancelled');
  update public.publication_targets set status = 'cancelled'
   where publication_id = p_publication and status not in ('published', 'cancelled');
  update public.publications set status = 'cancelled'
   where id = p_publication and status <> 'published'
     and not exists (select 1 from public.publication_targets where publication_id = p_publication and status = 'published');
  perform app.refresh_publication_status(p_publication);
end;
$$;

-- Reintenta un destino fallido o pendiente de acción (p. ej. tras reconectar la cuenta).
create or replace function public.retry_publication_target(p_target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
begin
  select * into t from public.publication_targets where id = p_target for update;
  if t is null or not app.has_role(t.organization_id, array['owner', 'administrator', 'approver']) then
    raise exception 'Destino no encontrado o sin permiso' using errcode = '42501';
  end if;
  if t.status not in ('failed', 'manual_action_required') then
    raise exception 'Sólo se reintentan destinos fallidos o pendientes de acción' using errcode = '22023';
  end if;
  update public.publication_targets set status = 'scheduled', scheduled_at = now(), last_error = null where id = p_target;
  insert into public.publication_jobs as j (organization_id, target_id, kind, run_at, idempotency_key)
  values (t.organization_id, t.id, 'publish', now(), t.idempotency_key || ':publish')
  on conflict (idempotency_key) do update
    set status = 'queued', run_at = now(), attempt = 0, last_error = null, locked_at = null, locked_by = null, finished_at = null
    where j.status <> 'running';
  insert into public.publication_logs (organization_id, target_id, event, message)
  values (t.organization_id, t.id, 'retry_requested', 'Reintento solicitado por un usuario');
  perform app.refresh_publication_status(t.publication_id);
end;
$$;

-- Publicación asistida: el usuario publicó a mano y registra el enlace.
create or replace function public.mark_target_published(p_target uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
begin
  select * into t from public.publication_targets where id = p_target for update;
  if t is null or not app.has_role(t.organization_id, array['owner', 'administrator', 'editor', 'approver']) then
    raise exception 'Destino no encontrado o sin permiso' using errcode = '42501';
  end if;
  if t.status <> 'manual_action_required' then
    raise exception 'Sólo se marcan a mano los destinos que requieren acción manual' using errcode = '22023';
  end if;
  if p_url is not null and p_url !~ '^https://' then
    raise exception 'El enlace debe empezar por https://' using errcode = '22023';
  end if;
  update public.publication_targets
     set status = 'published', external_url = p_url, published_at = now(), last_error = null
   where id = p_target;
  update public.publication_jobs set status = 'cancelled', finished_at = now()
   where target_id = p_target and status = 'queued';
  insert into public.publication_logs (organization_id, target_id, event, message, payload)
  values (t.organization_id, t.id, 'marked_published', 'Publicada manualmente', jsonb_build_object('url', p_url));
  perform app.refresh_publication_status(t.publication_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke all on function
  app.publication_transition_allowed(text, text),
  app.refresh_publication_status(uuid),
  public.connect_social_account(uuid, uuid, text, text, text, text, text, text[], timestamptz, text, text, integer),
  public.disconnect_social_account(uuid),
  public.create_publication(uuid, uuid, text, text, uuid, timestamptz, jsonb),
  public.schedule_publication(uuid, timestamptz),
  public.cancel_publication(uuid),
  public.retry_publication_target(uuid),
  public.mark_target_published(uuid, text)
from public, anon;

grant execute on function
  app.publication_transition_allowed(text, text),
  public.connect_social_account(uuid, uuid, text, text, text, text, text, text[], timestamptz, text, text, integer),
  public.disconnect_social_account(uuid),
  public.create_publication(uuid, uuid, text, text, uuid, timestamptz, jsonb),
  public.schedule_publication(uuid, timestamptz),
  public.cancel_publication(uuid),
  public.retry_publication_target(uuid),
  public.mark_target_published(uuid, text)
to authenticated;
grant execute on function app.refresh_publication_status(uuid) to service_role;

