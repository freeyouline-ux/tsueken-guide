-- アクセス集計の期間指定（今日・7日間・全期間・7日ごとの期間）用
-- Supabase SQL Editor で実行してください
begin;

create or replace function public.guide_page_view_summary_range(p_start date, p_end date)
returns table (page text, views bigint)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if not exists (select 1 from guide_analytics.admins as a where a.user_id = auth.uid()) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  return query
    select daily.page, sum(daily.views)::bigint
    from guide_analytics.daily_views as daily
    where (p_start is null or daily.day >= p_start)
      and (p_end is null or daily.day <= p_end)
    group by daily.page
    order by sum(daily.views) desc, daily.page;
end;
$function$;

revoke all on function public.guide_page_view_summary_range(date, date) from public, anon, authenticated;
grant execute on function public.guide_page_view_summary_range(date, date) to authenticated;

commit;
