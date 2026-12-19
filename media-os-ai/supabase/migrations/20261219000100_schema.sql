-- =============================================================================
-- MEDIA OS AI — Migración 0001: esquema base
-- -----------------------------------------------------------------------------
-- Convenciones:
--   * Todas las tablas de negocio llevan organization_id (aislamiento multiempresa).
--   * Las relaciones entre tablas de negocio usan claves foráneas compuestas
--     (id, organization_id) para que sea IMPOSIBLE enlazar filas de
--     organizaciones distintas, incluso por error de la aplicación.
--   * Estados como text + CHECK (más fáciles de evolucionar que ENUM).
--   * Fechas en timestamptz (UTC internamente).
-- =============================================================================

create schema if not exists app;
comment on schema app is 'Funciones internas de MEDIA OS AI. No expuesto por la API de datos.';

-- -----------------------------------------------------------------------------
-- Utilidades
-- -----------------------------------------------------------------------------
create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function app.validate_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.timezone is not null
     and not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Zona horaria no válida: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- organizations
-- -----------------------------------------------------------------------------
create table public.organizations (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null check (char_length(name) between 2 and 120),
  slug                   text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  timezone               text not null default 'America/Guayaquil',
  default_locale         text not null default 'es' check (default_locale in ('es', 'en')),
  autonomy_level         text not null default 'assisted' check (autonomy_level in ('manual', 'assisted', 'automated')),
  automations_paused     boolean not null default false,
  automations_paused_at  timestamptz,
  automations_paused_by  uuid,
  plan                   text not null default 'private' check (plan in ('private', 'free', 'pro', 'enterprise')),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
comment on column public.organizations.automations_paused is 'Interruptor de emergencia: si es true, el motor no ejecuta ninguna publicación automática.';

create trigger organizations_updated_at before update on public.organizations
  for each row execute function app.set_updated_at();
create trigger organizations_timezone before insert or update of timezone on public.organizations
  for each row execute function app.validate_timezone();

-- -----------------------------------------------------------------------------
-- users (perfil público ligado a auth.users)
-- -----------------------------------------------------------------------------
create table public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text check (full_name is null or char_length(full_name) <= 120),
  avatar_url  text,
  locale      text not null default 'es' check (locale in ('es', 'en')),
  timezone    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger users_updated_at before update on public.users
  for each row execute function app.set_updated_at();
create trigger users_timezone before insert or update of timezone on public.users
  for each row execute function app.validate_timezone();

alter table public.organizations
  add constraint organizations_paused_by_fkey foreign key (automations_paused_by)
  references public.users (id) on delete set null;

-- -----------------------------------------------------------------------------
-- memberships
-- -----------------------------------------------------------------------------
create table public.memberships (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  user_id          uuid not null references public.users (id) on delete cascade,
  role             text not null check (role in ('owner', 'administrator', 'editor', 'approver', 'analyst')),
  status           text not null default 'active' check (status in ('active', 'invited', 'suspended')),
  invited_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id) where status = 'active';

create trigger memberships_updated_at before update on public.memberships
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- brands + brand_profiles
-- -----------------------------------------------------------------------------
create table public.brands (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  slug             text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  name             text not null check (char_length(name) between 1 and 80),
  category         text check (category is null or char_length(category) <= 120),
  description      text check (description is null or char_length(description) <= 2000),
  status           text not null default 'pending_setup' check (status in ('active', 'pending_setup', 'archived')),
  audience         text not null default 'general' check (audience in ('general', 'kids')),
  languages        text[] not null default '{es}'
                   check (cardinality(languages) >= 1 and languages <@ array['es', 'en']::text[]),
  primary_color    text check (primary_color is null or primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color  text check (secondary_color is null or secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color     text check (accent_color is null or accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  position         integer not null default 0,
  archived_at      timestamptz,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, slug),
  unique (id, organization_id)
);
comment on column public.brands.audience is 'kids = contenido dirigido a niños: activa controles de cumplimiento (COPPA / "made for kids").';
create index brands_org_idx on public.brands (organization_id, position);

create trigger brands_updated_at before update on public.brands
  for each row execute function app.set_updated_at();

create table public.brand_profiles (
  brand_id          uuid primary key,
  organization_id   uuid not null,
  tone_of_voice     text check (tone_of_voice is null or char_length(tone_of_voice) <= 1000),
  target_audience   text check (target_audience is null or char_length(target_audience) <= 1000),
  editorial_style   text check (editorial_style is null or char_length(editorial_style) <= 2000),
  visual_identity   text check (visual_identity is null or char_length(visual_identity) <= 1000),
  topics            text[] not null default '{}',
  keywords          text[] not null default '{}',
  restrictions      text[] not null default '{}',
  default_ctas      text[] not null default '{}',
  default_hashtags  text[] not null default '{}',
  templates         jsonb not null default '{}'::jsonb check (jsonb_typeof(templates) = 'object'),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete cascade
);

create trigger brand_profiles_updated_at before update on public.brand_profiles
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- social_accounts + credenciales (separadas, sólo service_role)
-- -----------------------------------------------------------------------------
create table public.social_accounts (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  brand_id             uuid not null,
  platform             text not null check (platform in ('youtube', 'instagram', 'facebook', 'tiktok')),
  external_account_id  text not null,
  display_name         text,
  handle               text,
  avatar_url           text,
  status               text not null default 'connected'
                       check (status in ('connected', 'expired', 'revoked', 'error', 'pending_review')),
  scopes               text[] not null default '{}',
  token_expires_at     timestamptz,
  last_error           text,
  last_synced_at       timestamptz,
  connected_by         uuid references public.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (organization_id, platform, external_account_id),
  unique (id, organization_id),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete cascade
);
create index social_accounts_brand_idx on public.social_accounts (organization_id, brand_id);

create trigger social_accounts_updated_at before update on public.social_accounts
  for each row execute function app.set_updated_at();

create table public.social_account_credentials (
  social_account_id         uuid primary key,
  organization_id           uuid not null,
  access_token_ciphertext   text not null,
  refresh_token_ciphertext  text,
  key_version               integer not null default 1,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  foreign key (social_account_id, organization_id)
    references public.social_accounts (id, organization_id) on delete cascade
);
comment on table public.social_account_credentials is 'Tokens OAuth cifrados (AES-256-GCM en el backend). Nunca accesible desde el cliente.';

create trigger social_account_credentials_updated_at before update on public.social_account_credentials
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- media_assets + media_variants
-- -----------------------------------------------------------------------------
create table public.media_assets (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  brand_id           uuid not null,
  kind               text not null check (kind in ('video', 'image', 'audio', 'thumbnail', 'subtitle')),
  status             text not null default 'pending_upload'
                     check (status in ('pending_upload', 'uploaded', 'processing', 'ready', 'failed', 'archived')),
  storage_bucket     text not null default 'media',
  storage_path       text not null,
  original_filename  text not null check (char_length(original_filename) <= 255),
  mime_type          text not null,
  size_bytes         bigint not null check (size_bytes >= 0),
  checksum_sha256    text check (checksum_sha256 is null or checksum_sha256 ~ '^[a-f0-9]{64}$'),
  duration_seconds   numeric(10, 3) check (duration_seconds is null or duration_seconds >= 0),
  width              integer check (width is null or width > 0),
  height             integer check (height is null or height > 0),
  title              text,
  description        text,
  tags               text[] not null default '{}',
  metadata           jsonb not null default '{}'::jsonb,
  uploaded_by        uuid references public.users (id) on delete set null,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (storage_bucket, storage_path),
  unique (id, organization_id),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete restrict
);
create index media_assets_org_brand_idx on public.media_assets (organization_id, brand_id, created_at desc);
create index media_assets_checksum_idx on public.media_assets (organization_id, checksum_sha256) where checksum_sha256 is not null;

create trigger media_assets_updated_at before update on public.media_assets
  for each row execute function app.set_updated_at();

create table public.media_variants (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null,
  asset_id          uuid not null,
  preset            text not null,
  aspect_ratio      text not null check (aspect_ratio in ('16:9', '9:16', '1:1', '4:5', 'original')),
  status            text not null default 'queued' check (status in ('queued', 'processing', 'ready', 'failed')),
  storage_bucket    text not null default 'media',
  storage_path      text,
  mime_type         text,
  size_bytes        bigint check (size_bytes is null or size_bytes >= 0),
  width             integer,
  height            integer,
  duration_seconds  numeric(10, 3),
  error             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (asset_id, preset),
  unique (id, organization_id),
  foreign key (asset_id, organization_id) references public.media_assets (id, organization_id) on delete cascade
);

create trigger media_variants_updated_at before update on public.media_variants
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- publications, publication_targets, publication_jobs, publication_logs
-- -----------------------------------------------------------------------------
create table public.publications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  brand_id         uuid not null,
  title            text not null check (char_length(title) between 1 and 200),
  notes            text,
  source_asset_id  uuid,
  status           text not null default 'draft' check (status in (
                     'draft', 'processing', 'pending_review', 'approved', 'scheduled', 'publishing',
                     'published', 'failed', 'cancelled', 'manual_action_required')),
  autonomy_level   text not null default 'assisted' check (autonomy_level in ('manual', 'assisted', 'automated')),
  scheduled_at     timestamptz,
  created_by       uuid references public.users (id) on delete set null,
  approved_by      uuid references public.users (id) on delete set null,
  approved_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete restrict,
  foreign key (source_asset_id, organization_id) references public.media_assets (id, organization_id) on delete restrict
);
create index publications_org_status_idx on public.publications (organization_id, status);

create trigger publications_updated_at before update on public.publications
  for each row execute function app.set_updated_at();

create table public.publication_targets (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null,
  publication_id      uuid not null,
  platform            text not null check (platform in ('youtube', 'instagram', 'facebook', 'tiktok')),
  social_account_id   uuid,
  status              text not null default 'draft' check (status in (
                        'draft', 'processing', 'pending_review', 'approved', 'scheduled', 'publishing',
                        'published', 'failed', 'cancelled', 'manual_action_required')),
  title               text,
  description         text,
  hashtags            text[] not null default '{}',
  call_to_action      text,
  media_variant_id    uuid,
  thumbnail_asset_id  uuid,
  settings            jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  scheduled_at        timestamptz,
  idempotency_key     text not null default gen_random_uuid()::text unique,
  external_id         text,
  external_url        text,
  published_at        timestamptz,
  attempt_count       integer not null default 0 check (attempt_count >= 0),
  last_error          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique nulls not distinct (publication_id, platform, social_account_id),
  unique (id, organization_id),
  foreign key (publication_id, organization_id) references public.publications (id, organization_id) on delete cascade,
  foreign key (social_account_id, organization_id) references public.social_accounts (id, organization_id) on delete restrict,
  foreign key (media_variant_id, organization_id) references public.media_variants (id, organization_id) on delete restrict,
  foreign key (thumbnail_asset_id, organization_id) references public.media_assets (id, organization_id) on delete restrict
);
create unique index publication_targets_external_uniq on public.publication_targets (platform, external_id)
  where external_id is not null;
create index publication_targets_schedule_idx on public.publication_targets (organization_id, status, scheduled_at);

create trigger publication_targets_updated_at before update on public.publication_targets
  for each row execute function app.set_updated_at();

create table public.publication_jobs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  target_id        uuid not null,
  kind             text not null default 'publish' check (kind in ('publish', 'sync_status', 'fetch_analytics')),
  status           text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  run_at           timestamptz not null default now(),
  attempt          integer not null default 0 check (attempt >= 0),
  max_attempts     integer not null default 5 check (max_attempts between 1 and 20),
  locked_at        timestamptz,
  locked_by        text,
  finished_at      timestamptz,
  last_error       text,
  idempotency_key  text not null unique,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (target_id, organization_id) references public.publication_targets (id, organization_id) on delete cascade
);
create index publication_jobs_queue_idx on public.publication_jobs (run_at) where status = 'queued';
-- Como máximo un trabajo de publicación activo por destino: evita publicar dos veces.
create unique index publication_jobs_one_active_publish on public.publication_jobs (target_id)
  where kind = 'publish' and status in ('queued', 'running');

create trigger publication_jobs_updated_at before update on public.publication_jobs
  for each row execute function app.set_updated_at();

create table public.publication_logs (
  id               bigint generated always as identity primary key,
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  target_id        uuid,
  job_id           uuid,
  level            text not null default 'info' check (level in ('debug', 'info', 'warning', 'error')),
  event            text not null,
  message          text,
  payload          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  foreign key (target_id, organization_id) references public.publication_targets (id, organization_id) on delete cascade,
  foreign key (job_id, organization_id) references public.publication_jobs (id, organization_id) on delete cascade
);
create index publication_logs_target_idx on public.publication_logs (organization_id, target_id, created_at desc);

-- -----------------------------------------------------------------------------
-- editorial_calendar (entradas de planificación; las publicaciones programadas
-- se muestran a partir de publication_targets.scheduled_at)
-- -----------------------------------------------------------------------------
create table public.editorial_calendar (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  brand_id               uuid,
  publication_target_id  uuid,
  kind                   text not null default 'planning' check (kind in ('planning', 'slot', 'note', 'milestone')),
  title                  text not null check (char_length(title) between 1 and 200),
  notes                  text,
  starts_at              timestamptz not null,
  ends_at                timestamptz,
  all_day                boolean not null default false,
  timezone               text not null default 'America/Guayaquil',
  created_by             uuid references public.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete cascade,
  foreign key (publication_target_id, organization_id) references public.publication_targets (id, organization_id) on delete set null (publication_target_id)
);
create index editorial_calendar_range_idx on public.editorial_calendar (organization_id, starts_at);

create trigger editorial_calendar_updated_at before update on public.editorial_calendar
  for each row execute function app.set_updated_at();
create trigger editorial_calendar_timezone before insert or update of timezone on public.editorial_calendar
  for each row execute function app.validate_timezone();

-- -----------------------------------------------------------------------------
-- ai_generations (trazabilidad y costos de IA)
-- -----------------------------------------------------------------------------
create table public.ai_generations (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  brand_id               uuid,
  publication_target_id  uuid,
  provider               text not null,
  model                  text not null,
  task                   text not null check (task in ('title', 'description', 'hashtags', 'seo', 'hook', 'cta', 'translation', 'other')),
  language               text check (language is null or language in ('es', 'en')),
  status                 text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  input                  jsonb not null default '{}'::jsonb,
  output                 jsonb,
  input_tokens           integer not null default 0 check (input_tokens >= 0),
  output_tokens          integer not null default 0 check (output_tokens >= 0),
  cost_usd               numeric(12, 6) not null default 0 check (cost_usd >= 0),
  latency_ms             integer,
  error                  text,
  created_by             uuid references public.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete set null (brand_id),
  foreign key (publication_target_id, organization_id) references public.publication_targets (id, organization_id) on delete set null (publication_target_id)
);
create index ai_generations_org_idx on public.ai_generations (organization_id, created_at desc);

-- -----------------------------------------------------------------------------
-- analytics_snapshots
-- -----------------------------------------------------------------------------
create table public.analytics_snapshots (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  brand_id               uuid not null,
  social_account_id      uuid,
  publication_target_id  uuid,
  platform               text not null check (platform in ('youtube', 'instagram', 'facebook', 'tiktok')),
  scope                  text not null check (scope in ('account', 'content')),
  metrics                jsonb not null check (jsonb_typeof(metrics) = 'object'),
  period_start           timestamptz,
  period_end             timestamptz,
  captured_at            timestamptz not null default now(),
  source                 text not null default 'api' check (source in ('api', 'manual', 'import')),
  created_at             timestamptz not null default now(),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete cascade,
  foreign key (social_account_id, organization_id) references public.social_accounts (id, organization_id) on delete cascade,
  foreign key (publication_target_id, organization_id) references public.publication_targets (id, organization_id) on delete cascade
);
create index analytics_snapshots_idx on public.analytics_snapshots (organization_id, brand_id, platform, captured_at desc);

-- -----------------------------------------------------------------------------
-- revenue_records + expense_records
-- -----------------------------------------------------------------------------
create table public.revenue_records (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  brand_id         uuid,
  platform         text check (platform is null or platform in ('youtube', 'instagram', 'facebook', 'tiktok', 'other')),
  category         text not null check (category in ('ads', 'sponsorship', 'sale', 'subscription', 'affiliate', 'other')),
  amount           numeric(14, 2) not null check (amount >= 0),
  currency         char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  certainty        text not null default 'confirmed' check (certainty in ('confirmed', 'estimated')),
  occurred_on      date not null,
  description      text,
  reference        text,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete set null (brand_id)
);
create index revenue_records_idx on public.revenue_records (organization_id, occurred_on desc);
create trigger revenue_records_updated_at before update on public.revenue_records
  for each row execute function app.set_updated_at();

create table public.expense_records (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  brand_id         uuid,
  category         text not null check (category in (
                     'production', 'ai', 'storage', 'processing', 'external_service', 'operations', 'marketing', 'other')),
  amount           numeric(14, 2) not null check (amount >= 0),
  currency         char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  certainty        text not null default 'confirmed' check (certainty in ('confirmed', 'estimated')),
  occurred_on      date not null,
  vendor           text,
  description      text,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (brand_id, organization_id) references public.brands (id, organization_id) on delete set null (brand_id)
);
create index expense_records_idx on public.expense_records (organization_id, occurred_on desc);
create trigger expense_records_updated_at before update on public.expense_records
  for each row execute function app.set_updated_at();

-- -----------------------------------------------------------------------------
-- automation_runs (espejo de ejecuciones n8n; el estado crítico vive en el backend)
-- -----------------------------------------------------------------------------
create table public.automation_runs (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  workflow_key           text not null check (workflow_key ~ '^[a-z0-9_]+$'),
  status                 text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'cancelled')),
  trigger                text,
  external_execution_id  text,
  input                  jsonb not null default '{}'::jsonb,
  output                 jsonb,
  error                  text,
  started_at             timestamptz not null default now(),
  finished_at            timestamptz,
  created_at             timestamptz not null default now(),
  unique (workflow_key, external_execution_id)
);
create index automation_runs_idx on public.automation_runs (organization_id, started_at desc);

-- -----------------------------------------------------------------------------
-- notifications
-- -----------------------------------------------------------------------------
create table public.notifications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  user_id          uuid references public.users (id) on delete cascade,
  type             text not null,
  severity         text not null default 'info' check (severity in ('info', 'success', 'warning', 'error')),
  title            text not null,
  body             text,
  link             text,
  read_at          timestamptz,
  created_at       timestamptz not null default now()
);
comment on column public.notifications.user_id is 'null = visible para todos los miembros de la organización.';
create index notifications_idx on public.notifications (organization_id, user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- audit_logs (sólo inserción; sin FK para conservar historial)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id               bigint generated always as identity primary key,
  organization_id  uuid,
  actor_id         uuid,
  action           text not null,
  entity_type      text not null,
  entity_id        text,
  changes          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, created_at desc);
