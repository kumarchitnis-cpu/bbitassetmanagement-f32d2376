
create or replace function public.dashboard_activity()
returns jsonb language plpgsql security definer set search_path = public as $$
declare recent jsonb; daily jsonb;
begin
  if not public.is_active_user() then raise exception 'Authentication required.'; end if;
  select coalesce(jsonb_agg(r), '[]') into recent from (
    select action, entity_type, created_at from public.app_audit_log
    where outcome = 'SUCCESS' and action not in ('SIGNIN','GOOGLE_SIGNIN')
    order by created_at desc limit 8) r;
  select coalesce(jsonb_agg(d order by d.date), '[]') into daily from (
    select created_at::date as date, count(*) as count from public.app_audit_log
    where outcome = 'SUCCESS' and action not in ('SIGNIN','GOOGLE_SIGNIN')
      and created_at >= now() - interval '29 days'
    group by created_at::date) d;
  return jsonb_build_object('recent', recent, 'daily', daily);
end;
$$;
