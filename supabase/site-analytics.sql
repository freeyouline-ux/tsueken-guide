begin;

create schema if not exists guide_analytics;
revoke all on schema guide_analytics from public, anon, authenticated;

create table if not exists guide_analytics.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists guide_analytics.daily_views (
  day date not null,
  page text not null,
  views bigint not null check (views > 0),
  primary key (day, page)
);

alter table guide_analytics.admins enable row level security;
alter table guide_analytics.daily_views enable row level security;
revoke all on all tables in schema guide_analytics from public, anon, authenticated;

create or replace function public.guide_record_page_view(p_page text)
returns void
language sql
security definer
set search_path = ''
as $function$
  insert into guide_analytics.daily_views as daily (day, page, views)
  select (now() at time zone 'Asia/Tokyo')::date, p_page, 1
  where p_page in ('timeline', 'skills', 'change', 'posts', 'relic', 'equipment',
                   'destiny', 'monster', 'companions', 'pets', 'official',
                   'cooking', 'notices', 'appearance', 'synchro', 'collab',
                   'collab-railgun', 'updates', 'skills-guide', 'relic-guide', 'equipment-guide',
                   'destiny-guide', 'cooking-guide', 'monster-guide', 'companions-guide', 'pets-guide',
                   'events', 'event-detail')
  on conflict (day, page) do update set views = daily.views + 1;
$function$;

create or replace function public.guide_page_view_summary(p_days integer)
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
  if p_days is null or p_days not in (1, 7, 30) then
    raise exception 'Invalid reporting period' using errcode = '22023';
  end if;
  return query
    select daily.page, sum(daily.views)::bigint
    from guide_analytics.daily_views as daily
    where daily.day between (now() at time zone 'Asia/Tokyo')::date - (p_days - 1)
                        and (now() at time zone 'Asia/Tokyo')::date
    group by daily.page
    order by sum(daily.views) desc, daily.page;
end;
$function$;

revoke all on function public.guide_record_page_view(text) from public, anon, authenticated;
revoke all on function public.guide_page_view_summary(integer) from public, anon, authenticated;
grant execute on function public.guide_record_page_view(text) to anon;
grant execute on function public.guide_page_view_summary(integer) to authenticated;

commit;
