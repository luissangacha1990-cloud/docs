-- =============================================================================
-- MEDIA OS AI — Migración 0003: funciones, auditoría y arranque de organización
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Perfil público automático al crear un usuario en Supabase Auth
-- -----------------------------------------------------------------------------
create or replace function app.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    nullif(left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function app.handle_auth_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_auth_user();
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function app.handle_auth_user_email_change();

-- -----------------------------------------------------------------------------
-- Auditoría genérica
-- -----------------------------------------------------------------------------
create or replace function app.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_org uuid;
begin
  v_org := case
    when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid
    else (v_row ->> 'organization_id')::uuid
  end;

  if tg_op = 'UPDATE' then
    for v_key in select jsonb_object_keys(v_new) loop
      if v_key <> 'updated_at' and (v_new -> v_key) is distinct from (v_old -> v_key) then
        v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('old', v_old -> v_key, 'new', v_new -> v_key));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then
      return new;
    end if;
  elsif tg_op = 'INSERT' then
    v_changes := v_new - 'created_at' - 'updated_at';
  else
    v_changes := v_old - 'created_at' - 'updated_at';
  end if;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
  values (
    v_org,
    (select auth.uid()),
    lower(tg_op),
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'brand_id'),
    v_changes
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_organizations after insert or update or delete on public.organizations
  for each row execute function app.audit_row_change();
create trigger audit_memberships after insert or update or delete on public.memberships
  for each row execute function app.audit_row_change();
create trigger audit_brands after insert or update or delete on public.brands
  for each row execute function app.audit_row_change();
create trigger audit_brand_profiles after insert or update or delete on public.brand_profiles
  for each row execute function app.audit_row_change();
create trigger audit_social_accounts after insert or update or delete on public.social_accounts
  for each row execute function app.audit_row_change();
create trigger audit_media_assets after insert or update or delete on public.media_assets
  for each row execute function app.audit_row_change();
create trigger audit_publications after insert or update or delete on public.publications
  for each row execute function app.audit_row_change();
create trigger audit_publication_targets after insert or update or delete on public.publication_targets
  for each row execute function app.audit_row_change();
create trigger audit_revenue_records after insert or update or delete on public.revenue_records
  for each row execute function app.audit_row_change();
create trigger audit_expense_records after insert or update or delete on public.expense_records
  for each row execute function app.audit_row_change();
-- social_account_credentials NO se audita para no copiar secretos.

-- -----------------------------------------------------------------------------
-- Arranque: crear organización con propietario y las 6 marcas iniciales
-- -----------------------------------------------------------------------------
create or replace function public.create_organization(
  p_name text,
  p_slug text,
  p_timezone text default 'America/Guayaquil'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org uuid;
  v_brand uuid;
  v_preset record;
begin
  if v_user is null then
    raise exception 'Debes iniciar sesión' using errcode = '42501';
  end if;
  if not exists (select 1 from public.users where id = v_user) then
    raise exception 'Perfil de usuario no encontrado' using errcode = 'P0002';
  end if;
  -- Etapa privada: una organización por usuario. Se relajará en la fase SaaS.
  if exists (select 1 from public.memberships where user_id = v_user) then
    raise exception 'Ya perteneces a una organización' using errcode = '23505';
  end if;

  insert into public.organizations (name, slug, timezone)
  values (trim(p_name), lower(trim(p_slug)), coalesce(nullif(trim(p_timezone), ''), 'America/Guayaquil'))
  returning id into v_org;

  insert into public.memberships (organization_id, user_id, role, status)
  values (v_org, v_user, 'owner', 'active');

  for v_preset in
    select * from (values
      (1, 'dossier-magnate', 'DOSSIER MAGNATE', 'Documentales empresariales',
       'Documentales sobre grandes corporaciones, estrategia empresarial, dinero, poder e historia de empresas.',
       'active', 'general', array['es', 'en'], '#0A0A0A', '#C9A646', '#F8FAFC',
       'Cinematográfico, analítico y riguroso. Narración seria, premium y basada en hechos verificables.',
       'Adultos interesados en negocios, emprendimiento, inversión e historia empresarial.',
       'Diseño editorial premium con estética cinematográfica.',
       'Negro profundo, dorado mate y blanco.',
       array['Grandes corporaciones', 'Estrategias empresariales', 'Dinero y poder', 'Historia de empresas', 'Modelos de negocio'],
       array['documental', 'negocios', 'empresas', 'estrategia', 'business documentary'],
       array['No afirmar datos financieros sin fuente', 'Evitar el sensacionalismo engañoso', 'No dar asesoría financiera'],
       array['Suscríbete para más documentales empresariales', 'Subscribe for more business documentaries']),
      (2, 'tuki-studio-ai', 'TUKI STUDIO AI', 'Entretenimiento infantil',
       'Canciones infantiles, aventuras, aprendizaje y animaciones 2D/3D para niños de 2 a 9 años.',
       'active', 'kids', array['es', 'en'], '#FF6B6B', '#4ECDC4', '#FFD93D',
       'Alegre, cálido, sencillo y educativo. Frases cortas y vocabulario apropiado para la edad.',
       'Niños de 2 a 9 años y sus familias (el contenido se dirige a niños; la comunicación comercial a los adultos).',
       'Colorido, familiar y educativo con personajes consistentes.',
       'Paleta colorida y amigable.',
       array['Canciones infantiles', 'Aventuras', 'Aprendizaje', 'Animaciones 2D y 3D'],
       array['canciones infantiles', 'educación infantil', 'kids songs', 'learning'],
       array['Contenido marcado como dirigido a niños', 'Sin llamados a comprar dirigidos a niños', 'Sin enlaces externos ni solicitud de datos personales', 'Sin violencia ni miedo intenso'],
       array['Canta con nosotros', 'Sing along with us']),
      (3, 'sound-legacy', 'SOUND LEGACY', 'Música personalizada',
       'Canciones personalizadas de cumpleaños, románticas, familiares, empresariales y celebraciones especiales.',
       'active', 'general', array['es', 'en'], '#1E1B4B', '#D4AF37', '#F8FAFC',
       'Emotivo, cercano y profesional. Enfocado en momentos especiales y en la conversión a clientes.',
       'Personas y empresas que buscan regalos o piezas musicales personalizadas.',
       'Promoción musical con enfoque comercial honesto.',
       'Tonos profundos con acentos dorados.',
       array['Canciones de cumpleaños', 'Canciones románticas', 'Canciones familiares', 'Canciones empresariales', 'Celebraciones especiales'],
       array['canción personalizada', 'regalo musical', 'custom song', 'personalized song'],
       array['No prometer plazos de entrega no confirmados', 'Precios sólo si están vigentes'],
       array['Pide tu canción personalizada', 'Order your custom song']),
      (4, 'marca-4', 'Marca 4', null, null, 'pending_setup', 'general', array['es'], null, null, null,
       null, null, null, null, array[]::text[], array[]::text[], array[]::text[], array[]::text[]),
      (5, 'marca-5', 'Marca 5', null, null, 'pending_setup', 'general', array['es'], null, null, null,
       null, null, null, null, array[]::text[], array[]::text[], array[]::text[], array[]::text[]),
      (6, 'marca-6', 'Marca 6', null, null, 'pending_setup', 'general', array['es'], null, null, null,
       null, null, null, null, array[]::text[], array[]::text[], array[]::text[], array[]::text[])
    ) as t(position, slug, name, category, description, status, audience, languages,
           primary_color, secondary_color, accent_color,
           tone, target, style, visual, topics, keywords, restrictions, ctas)
  loop
    insert into public.brands (organization_id, slug, name, category, description, status, audience, languages,
                               primary_color, secondary_color, accent_color, position, created_by)
    values (v_org, v_preset.slug, v_preset.name, v_preset.category, v_preset.description, v_preset.status,
            v_preset.audience, v_preset.languages, v_preset.primary_color, v_preset.secondary_color,
            v_preset.accent_color, v_preset.position, v_user)
    returning id into v_brand;

    insert into public.brand_profiles (brand_id, organization_id, tone_of_voice, target_audience, editorial_style,
                                       visual_identity, topics, keywords, restrictions, default_ctas)
    values (v_brand, v_org, v_preset.tone, v_preset.target, v_preset.style, v_preset.visual,
            v_preset.topics, v_preset.keywords, v_preset.restrictions, v_preset.ctas);
  end loop;

  return v_org;
end;
$$;

revoke execute on function public.create_organization(text, text, text) from public, anon;
grant execute on function public.create_organization(text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Crear marca con su perfil (transaccional). Respeta RLS (SECURITY INVOKER).
-- -----------------------------------------------------------------------------
create or replace function public.create_brand(
  p_org uuid,
  p_name text,
  p_slug text,
  p_category text default null,
  p_audience text default 'general',
  p_languages text[] default array['es']
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_brand uuid;
  v_position integer;
begin
  select coalesce(max(position), 0) + 1 into v_position from public.brands where organization_id = p_org;

  insert into public.brands (organization_id, slug, name, category, audience, languages, status, position, created_by)
  values (p_org, lower(trim(p_slug)), trim(p_name), nullif(trim(p_category), ''), p_audience, p_languages,
          'pending_setup', v_position, (select auth.uid()))
  returning id into v_brand;

  insert into public.brand_profiles (brand_id, organization_id) values (v_brand, p_org);
  return v_brand;
end;
$$;

revoke execute on function public.create_brand(uuid, text, text, text, text, text[]) from public, anon;
grant execute on function public.create_brand(uuid, text, text, text, text, text[]) to authenticated;

-- -----------------------------------------------------------------------------
-- Indicadores del dashboard (datos reales; respeta RLS)
-- -----------------------------------------------------------------------------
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
    'videos_available',     (select count(*) from public.media_assets where organization_id = p_org and kind = 'video' and status in ('uploaded', 'ready')),
    'scheduled',            (select count(*) from public.publication_targets where organization_id = p_org and status = 'scheduled'),
    'published',            (select count(*) from public.publication_targets where organization_id = p_org and status = 'published'),
    'failed',               (select count(*) from public.publication_targets where organization_id = p_org and status = 'failed'),
    'pending_review',       (select count(*) from public.publications where organization_id = p_org and status = 'pending_review'),
    'generated_at',         now()
  );
$$;

revoke execute on function public.dashboard_metrics(uuid) from public, anon;
grant execute on function public.dashboard_metrics(uuid) to authenticated;

-- Las funciones de trigger no deben poder invocarse por la API.
revoke execute on function app.handle_new_auth_user(), app.handle_auth_user_email_change(),
  app.audit_row_change(), app.guard_organization_update(), app.guard_user_update(),
  app.guard_last_owner(), app.guard_publication_approval(), app.block_mutation(),
  app.set_updated_at(), app.validate_timezone() from public, anon, authenticated;
