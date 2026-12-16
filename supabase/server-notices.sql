begin;

create schema if not exists guide_analytics;
revoke all on schema guide_analytics from public, anon, authenticated;
create table if not exists guide_analytics.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table guide_analytics.admins enable row level security;
revoke all on guide_analytics.admins from public, anon, authenticated;

create table if not exists public.server_notices (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  server_id text not null,
  category text not null check (category in ('event', 'guild', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  created_at timestamptz not null default now()
);

alter table public.server_notices drop constraint if exists server_notices_server_id_check;
alter table public.server_notices add constraint server_notices_server_id_check
  check (server_id = 'all' or (server_id ~ '^(9[0-9]{6}|realm-[0-9]+(-[a-z0-9]+)*)$' and length(server_id) <= 60));

create or replace function public.server_notice_can_publish_all()
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from guide_analytics.admins where user_id = auth.uid());
$$;
revoke all on function public.server_notice_can_publish_all() from public, anon;
grant execute on function public.server_notice_can_publish_all() to authenticated;

create index if not exists server_notices_server_created on public.server_notices (server_id, created_at desc, id);
alter table public.server_notices enable row level security;
revoke all on public.server_notices from public, anon, authenticated;

create or replace function public.server_notice_list_scoped(p_server text, p_category text, p_mine boolean, p_offset integer)
returns table (
  id uuid, category text, title text, body text, starts_on date, ends_on date, owned boolean, all_servers boolean
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.category, n.title, n.body, n.starts_on, n.ends_on,
         coalesce(n.author_id = auth.uid(), false), n.server_id = 'all'
  from public.server_notices n
  where (n.server_id = p_server or n.server_id = 'all')
    and (p_category is null or n.category = p_category)
    and case when p_mine then n.author_id = auth.uid()
        else (now() at time zone 'Asia/Tokyo')::date between n.starts_on and n.ends_on end
  order by n.created_at desc, n.id
  limit 21 offset greatest(p_offset, 0);
$$;

revoke all on function public.server_notice_list_scoped(text, text, boolean, integer) from public;
grant execute on function public.server_notice_list_scoped(text, text, boolean, integer) to anon, authenticated;

create or replace function public.server_notice_list(p_server text, p_category text, p_mine boolean, p_offset integer)
returns table (id uuid, category text, title text, body text, starts_on date, ends_on date, owned boolean)
language sql stable security definer set search_path = '' as $$
  select n.id, n.category, n.title, n.body, n.starts_on, n.ends_on, n.owned
  from public.server_notice_list_scoped(p_server, p_category, p_mine, p_offset) as n;
$$;

create or replace function public.server_notice_publish(
  p_server text, p_category text, p_title text, p_body text, p_start date, p_end date
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  notice_id uuid;
begin
  if actor is null then raise exception '投稿者を確認できません。'; end if;
  if p_server = 'all' and not public.server_notice_can_publish_all() then
    raise exception '全サーバーに投稿できるのは管理者のみです。' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start
     or p_end < (now() at time zone 'Asia/Tokyo')::date then
    raise exception '公開終了日を今日以降かつ公開開始日以降に設定してください。';
  end if;
  insert into public.server_notices (author_id, server_id, category, title, body, starts_on, ends_on)
  values (actor, p_server, p_category, btrim(p_title), btrim(p_body), p_start, p_end)
  returning id into notice_id;
  return notice_id;
end;
$$;

create or replace function public.server_notice_delete(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.server_notices where id = p_id and author_id = auth.uid();
  if not found then raise exception '自分のお知らせのみ削除できます。'; end if;
end;
$$;

revoke all on function public.server_notice_list(text, text, boolean, integer) from public;
grant execute on function public.server_notice_list(text, text, boolean, integer) to anon, authenticated;
revoke all on function public.server_notice_publish(text, text, text, text, date, date),
  public.server_notice_delete(uuid) from public, anon;
grant execute on function public.server_notice_publish(text, text, text, text, date, date),
  public.server_notice_delete(uuid) to authenticated;

commit;
