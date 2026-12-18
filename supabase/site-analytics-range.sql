-- アクセス集計の日別表示（今日・直近7日間・全期間）用
-- Supabase SQL Editor で実行してください
begin;

create or replace function public.guide_page_view_daily_range(p_start date, p_end date)
returns table (day date, page text, views bigint)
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
    select daily.day, daily.page, daily.views
    from guide_analytics.daily_views as daily
    where (p_start is null or daily.day >= p_start)
      and (p_end is null or daily.day <= p_end)
    order by daily.day, daily.views desc, daily.page;
end;
$function$;

revoke all on function public.guide_page_view_daily_range(date, date) from public, anon, authenticated;
grant execute on function public.guide_page_view_daily_range(date, date) to authenticated;

commit;
