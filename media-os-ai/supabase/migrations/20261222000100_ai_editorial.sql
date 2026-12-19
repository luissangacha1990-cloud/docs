-- =============================================================================
-- MEDIA OS AI — Migración: IA editorial (Fase 3)
-- -----------------------------------------------------------------------------
-- * Presupuesto mensual de IA por organización (USD) y consumo del mes.
-- * Nuevas tareas: 'pack' (paquete completo para una red) y 'shorts' (propuesta
--   de fragmentos a partir de subtítulos).
-- * Los editores registran sus propias generaciones (la llamada al proveedor la
--   hace el servidor; el navegador nunca ve la clave de API).
-- * Alertas automáticas al superar el 80 % y el 100 % del presupuesto.
-- =============================================================================

alter table public.organizations
  add column ai_monthly_budget_usd numeric(10, 2) not null default 20
    check (ai_monthly_budget_usd >= 0 and ai_monthly_budget_usd <= 100000);
comment on column public.organizations.ai_monthly_budget_usd is
  'Tope mensual de gasto en IA (USD). 0 = IA desactivada. Se aplica antes de cada generación.';

alter table public.ai_generations drop constraint ai_generations_task_check;
alter table public.ai_generations add constraint ai_generations_task_check
  check (task in ('title', 'description', 'hashtags', 'seo', 'hook', 'cta', 'translation', 'pack', 'shorts', 'other'));

create index ai_generations_brand_idx on public.ai_generations (organization_id, brand_id, created_at desc);

grant insert on public.ai_generations to authenticated;

create policy ai_generations_insert on public.ai_generations for insert to authenticated
  with check (
    app.has_role(organization_id, array['owner', 'administrator', 'editor'])
    and created_by = (select auth.uid())
    and publication_target_id is null
  );

-- Inicio del mes en curso según la zona horaria de la organización.
create or replace function app.org_month_start(p_org uuid)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('month', now() at time zone o.timezone) at time zone o.timezone
  from public.organizations o where o.id = p_org;
$$;
grant execute on function app.org_month_start(uuid) to authenticated, service_role;

create or replace function public.ai_usage(p_org uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'budget_usd', (select ai_monthly_budget_usd from public.organizations where id = p_org),
    'spent_usd', coalesce((
      select sum(cost_usd) from public.ai_generations
      where organization_id = p_org and created_at >= app.org_month_start(p_org)), 0),
    'generations', (
      select count(*) from public.ai_generations
      where organization_id = p_org and created_at >= app.org_month_start(p_org)),
    'month_start', app.org_month_start(p_org)
  );
$$;
revoke execute on function public.ai_usage(uuid) from public, anon;
grant execute on function public.ai_usage(uuid) to authenticated;

create or replace function app.ai_budget_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_budget numeric;
  v_after numeric;
  v_before numeric;
  v_threshold numeric;
begin
  if new.cost_usd <= 0 then
    return new;
  end if;
  select ai_monthly_budget_usd into v_budget from public.organizations where id = new.organization_id;
  if v_budget is null or v_budget <= 0 then
    return new;
  end if;
  select coalesce(sum(cost_usd), 0) into v_after
  from public.ai_generations
  where organization_id = new.organization_id and created_at >= app.org_month_start(new.organization_id);
  v_before := v_after - new.cost_usd;

  foreach v_threshold in array array[1.0, 0.8] loop
    if v_before < v_budget * v_threshold and v_after >= v_budget * v_threshold then
      insert into public.notifications (organization_id, type, severity, title, body, link)
      values (
        new.organization_id,
        'ai_budget',
        case when v_threshold >= 1 then 'error' else 'warning' end,
        case when v_threshold >= 1 then 'Presupuesto de IA agotado' else 'Presupuesto de IA al 80 %' end,
        format('Gasto del mes: %s USD de %s USD.', round(v_after, 4), v_budget),
        '/settings'
      );
      exit;
    end if;
  end loop;
  return new;
end;
$$;
revoke execute on function app.ai_budget_alert() from public, anon, authenticated;

create trigger ai_generations_budget_alert after insert on public.ai_generations
  for each row execute function app.ai_budget_alert();
