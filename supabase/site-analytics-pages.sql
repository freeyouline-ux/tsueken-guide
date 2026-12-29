-- 既存サイトへの計測対象追加。日別データ・管理者・既存権限を保持します。
begin;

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

commit;
