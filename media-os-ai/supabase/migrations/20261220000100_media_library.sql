-- =============================================================================
-- MEDIA OS AI — Migración 0004 (Fase 2): biblioteca multimedia y Video Studio
-- =============================================================================
--  * Bucket privado "media" en Supabase Storage. Rutas: <org>/<marca>/<asset>/<archivo>
--  * Políticas de Storage ligadas a la organización y a un registro pendiente.
--  * Cola de trabajos de procesamiento (media_jobs) para el worker con FFmpeg.
--  * Cuota de almacenamiento por organización.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Columnas nuevas
-- -----------------------------------------------------------------------------
alter table public.organizations
  add column storage_quota_bytes bigint not null default 1073741824 check (storage_quota_bytes > 0);
comment on column public.organizations.storage_quota_bytes is 'Cuota de almacenamiento multimedia (por defecto 1 GB, el almacenamiento del plan Free de Supabase).';

alter table public.media_assets
  add column poster_path text,
  add column source_asset_id uuid,
  add column error text,
  add constraint media_assets_source_fkey foreign key (source_asset_id, organization_id)
    references public.media_assets (id, organization_id) on delete set null (source_asset_id);
comment on column public.media_assets.poster_path is 'Vista previa (JPG) generada por el worker, dentro del mismo bucket.';
comment on column public.media_assets.source_asset_id is 'Archivo del que se derivó (clip, audio extraído, miniatura).';

create index media_assets_kind_idx on public.media_assets (organization_id, kind, status);

-- -----------------------------------------------------------------------------
-- media_jobs
-- -----------------------------------------------------------------------------
create table public.media_jobs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  asset_id         uuid not null,
  kind             text not null check (kind in (
                     'probe', 'poster', 'thumbnail', 'variant', 'extract_audio', 'clip', 'compress', 'convert', 'subtitles')),
  params           jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  status           text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  attempt          integer not null default 0 check (attempt >= 0),
  max_attempts     integer not null default 3 check (max_attempts between 1 and 10),
  run_at           timestamptz not null default now(),
  locked_at        timestamptz,
  locked_by        text,
  started_at       timestamptz,
  finished_at      timestamptz,
  progress         smallint check (progress is null or progress between 0 and 100),
  result           jsonb,
  error            text,
  requested_by     uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (asset_id, organization_id) references public.media_assets (id, organization_id) on delete cascade
);
create index media_jobs_queue_idx on public.media_jobs (run_at) where status = 'queued';
create index media_jobs_asset_idx on public.media_jobs (organization_id, asset_id, created_at desc);
-- Idempotencia: el mismo trabajo (tipo + parámetros) no puede estar dos veces en curso.
create unique index media_jobs_one_active on public.media_jobs (asset_id, kind, md5(params::text))
  where status in ('queued', 'running');

create trigger media_jobs_updated_at before update on public.media_jobs
  for each row execute function app.set_updated_at();

alter table public.media_jobs enable row level security;
-- Supabase concede privilegios amplios por defecto a las tablas nuevas: se revocan explícitamente.
revoke all on public.media_jobs from anon, authenticated;
grant select, insert on public.media_jobs to authenticated;
grant all on public.media_jobs to service_role;

create policy media_jobs_select on public.media_jobs for select to authenticated
  using (app.is_member(organization_id));
-- El usuario sólo puede encolar trabajos manuales y en estado inicial.
create policy media_jobs_insert on public.media_jobs for insert to authenticated
  with check (
    app.has_role(organization_id, array['owner', 'administrator', 'editor'])
    and status = 'queued' and attempt = 0 and kind not in ('probe', 'poster')
    and requested_by = (select auth.uid())
  );

-- -----------------------------------------------------------------------------
-- Protección de media_assets: los datos técnicos sólo los escribe el sistema
-- -----------------------------------------------------------------------------
create or replace function app.guard_media_asset()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.is_trusted_context() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending_upload' or new.checksum_sha256 is not null or new.duration_seconds is not null
       or new.width is not null or new.height is not null or new.poster_path is not null
       or new.source_asset_id is not null or new.metadata <> '{}'::jsonb then
      raise exception 'Los archivos nuevos deben registrarse con register_media_upload' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.storage_bucket is distinct from old.storage_bucket or new.storage_path is distinct from old.storage_path
     or new.size_bytes is distinct from old.size_bytes or new.mime_type is distinct from old.mime_type
     or new.kind is distinct from old.kind or new.brand_id is distinct from old.brand_id
     or new.checksum_sha256 is distinct from old.checksum_sha256
     or new.duration_seconds is distinct from old.duration_seconds
     or new.width is distinct from old.width or new.height is distinct from old.height
     or new.metadata is distinct from old.metadata or new.poster_path is distinct from old.poster_path
     or new.source_asset_id is distinct from old.source_asset_id or new.original_filename is distinct from old.original_filename
     or new.uploaded_by is distinct from old.uploaded_by or new.error is distinct from old.error then
    raise exception 'Los datos técnicos del archivo sólo los modifica el sistema' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    -- Transiciones permitidas al usuario: confirmar subida, archivar y restaurar.
    if not (
      (old.status = 'pending_upload' and new.status = 'uploaded')
      or (old.status in ('ready', 'failed', 'uploaded') and new.status = 'archived')
      or (old.status = 'archived' and new.status = 'ready' and old.checksum_sha256 is not null)
    ) then
      raise exception 'Cambio de estado no permitido: % → %', old.status, new.status using errcode = '42501';
    end if;
    new.archived_at := case when new.status = 'archived' then now() else null end;
  end if;
  return new;
end;
$$;
create trigger media_assets_guard before insert or update on public.media_assets
  for each row execute function app.guard_media_asset();

-- Al confirmar la subida, se encola el análisis técnico automáticamente.
create or replace function app.enqueue_probe_on_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'uploaded' and old.status = 'pending_upload' then
    insert into public.media_jobs (organization_id, asset_id, kind, requested_by)
    values (new.organization_id, new.id, 'probe', (select auth.uid()))
    on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger media_assets_enqueue_probe after update of status on public.media_assets
  for each row execute function app.enqueue_probe_on_upload();

-- -----------------------------------------------------------------------------
-- Registro de subida (RLS aplicado: SECURITY INVOKER)
-- -----------------------------------------------------------------------------
create or replace function public.register_media_upload(
  p_org uuid,
  p_brand uuid,
  p_kind text,
  p_filename text,
  p_mime text,
  p_size bigint,
  p_safe_name text
)
returns table (asset_id uuid, storage_path text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_path text;
  v_used bigint;
  v_quota bigint;
begin
  if p_safe_name !~ '^[a-z0-9][a-z0-9._-]{0,99}$' then
    raise exception 'Nombre de archivo no válido' using errcode = '22023';
  end if;

  select storage_quota_bytes into v_quota from public.organizations where id = p_org;
  if v_quota is null then
    raise exception 'Organización no encontrada' using errcode = '42501';
  end if;
  select coalesce((select sum(size_bytes) from public.media_assets where organization_id = p_org), 0)
       + coalesce((select sum(size_bytes) from public.media_variants where organization_id = p_org), 0)
    into v_used;
  if v_used + p_size > v_quota then
    raise exception 'Cuota de almacenamiento superada: % de % bytes usados', v_used, v_quota using errcode = '53400';
  end if;

  v_path := p_org::text || '/' || p_brand::text || '/' || v_id::text || '/' || p_safe_name;

  insert into public.media_assets (id, organization_id, brand_id, kind, status, storage_bucket, storage_path,
                                   original_filename, mime_type, size_bytes, title, uploaded_by)
  values (v_id, p_org, p_brand, p_kind, 'pending_upload', 'media', v_path,
          left(p_filename, 255), p_mime, p_size,
          left(regexp_replace(p_filename, '\.[A-Za-z0-9]{1,8}$', ''), 200), (select auth.uid()));

  return query select v_id, v_path;
end;
$$;
revoke execute on function public.register_media_upload(uuid, uuid, text, text, text, bigint, text) from public, anon;
grant execute on function public.register_media_upload(uuid, uuid, text, text, text, bigint, text) to authenticated;

-- Rechazo de una subida cuyo contenido no supera la validación del servidor
-- (firma de archivo o tamaño distintos de lo declarado). Sólo sobre registros pendientes.
create or replace function public.reject_media_upload(p_asset uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.media_assets where id = p_asset and status = 'pending_upload';
  if v_org is null or not app.has_role(v_org, array['owner', 'administrator', 'editor']) then
    raise exception 'Subida no encontrada' using errcode = '42501';
  end if;
  update public.media_assets
     set status = 'failed', error = left(coalesce(p_reason, 'Archivo rechazado'), 500)
   where id = p_asset;
end;
$$;
revoke execute on function public.reject_media_upload(uuid, text) from public, anon;
grant execute on function public.reject_media_upload(uuid, text) to authenticated;

-- Uso de almacenamiento (respeta RLS)
create or replace function public.storage_usage(p_org uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'quota_bytes', (select storage_quota_bytes from public.organizations where id = p_org),
    'assets_bytes', coalesce((select sum(size_bytes) from public.media_assets where organization_id = p_org), 0),
    'variants_bytes', coalesce((select sum(size_bytes) from public.media_variants where organization_id = p_org), 0),
    'by_kind', coalesce((
      select jsonb_object_agg(kind, total) from (
        select kind, sum(size_bytes) as total from public.media_assets where organization_id = p_org group by kind
      ) k), '{}'::jsonb),
    'count', (select count(*) from public.media_assets where organization_id = p_org and status not in ('archived', 'pending_upload'))
  );
$$;
revoke execute on function public.storage_usage(uuid) from public, anon;
grant execute on function public.storage_usage(uuid) to authenticated;

-- El indicador "videos disponibles" sólo cuenta los listos.
create or replace function public.dashboard_metrics(p_org uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'active_brands',        (select count(*) from public.brands where organization_id = p_org and status = 'active'),
    'pending_setup_brands', (select count(*) from public.brands where organization_id = p_org and status = 'pending_setup'),
    'connected_accounts',   (select count(*) from public.social_accounts where organization_id = p_org and status = 'connected'),
    'videos_available',     (select count(*) from public.media_assets where organization_id = p_org and kind = 'video' and status = 'ready'),
    'scheduled',            (select count(*) from public.publication_targets where organization_id = p_org and status = 'scheduled'),
    'published',            (select count(*) from public.publication_targets where organization_id = p_org and status = 'published'),
    'failed',               (select count(*) from public.publication_targets where organization_id = p_org and status = 'failed'),
    'pending_review',       (select count(*) from public.publications where organization_id = p_org and status = 'pending_review'),
    'generated_at',         now()
  );
$$;

-- -----------------------------------------------------------------------------
-- Supabase Storage: bucket privado y políticas
-- -----------------------------------------------------------------------------
-- Extrae la organización del primer segmento de la ruta (null si no es un UUID).
create or replace function app.org_from_path(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;
grant execute on function app.org_from_path(text) to authenticated, service_role;

insert into storage.buckets (id, name, public, allowed_mime_types)
values ('media', 'media', false, array[
  'application/x-subrip', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'image/jpeg', 'image/png',
  'image/webp', 'text/vtt', 'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/x-matroska'])
on conflict (id) do update set public = false, allowed_mime_types = excluded.allowed_mime_types;

create policy media_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'media' and app.is_member(app.org_from_path(name)));

-- Sólo se puede subir a una ruta previamente registrada y pendiente.
create policy media_objects_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media'
    and app.has_role(app.org_from_path(name), array['owner', 'administrator', 'editor'])
    and exists (
      select 1 from public.media_assets a
      where a.storage_bucket = 'media' and a.storage_path = name and a.status = 'pending_upload'
    )
  );

create policy media_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and app.has_role(app.org_from_path(name), array['owner', 'administrator']));

revoke execute on function app.guard_media_asset(), app.enqueue_probe_on_upload() from public, anon, authenticated;
