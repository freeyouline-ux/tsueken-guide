begin;

-- ご意見フォーム（旧サーバー内募集の後継）
-- 区分: realm=界域追加 / bug=不具合報告 / info=情報提供 / other=その他
-- 投稿は匿名認証ユーザーからRPC経由のみ。閲覧・削除は guide_analytics.admins の管理者のみ。

create table if not exists public.feedback_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null,
  category text not null check (category in ('realm', 'bug', 'info', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists feedback_posts_category_created
  on public.feedback_posts (category, created_at desc, id);

alter table public.feedback_posts enable row level security;
revoke all on public.feedback_posts from public, anon, authenticated;

create or replace function public.feedback_submit(p_category text, p_title text, p_body text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  new_id uuid;
begin
  if actor is null then raise exception '送信者を確認できません。'; end if;
  insert into public.feedback_posts (author_id, category, title, body)
  values (actor, p_category, btrim(p_title), btrim(p_body))
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.feedback_list(p_category text, p_offset integer)
returns table (id uuid, category text, title text, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from guide_analytics.admins a where a.user_id = auth.uid()) then
    raise exception '管理者のみ閲覧できます。' using errcode = '42501';
  end if;
  return query
    select f.id, f.category, f.title, f.body, f.created_at
    from public.feedback_posts f
    where p_category is null or f.category = p_category
    order by f.created_at desc, f.id
    limit 50 offset greatest(p_offset, 0);
end;
$$;

create or replace function public.feedback_counts()
returns table (category text, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from guide_analytics.admins a where a.user_id = auth.uid()) then
    raise exception '管理者のみ閲覧できます。' using errcode = '42501';
  end if;
  return query
    select f.category, count(*)::bigint
    from public.feedback_posts f
    group by f.category;
end;
$$;

create or replace function public.feedback_delete(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from guide_analytics.admins a where a.user_id = auth.uid()) then
    raise exception '管理者のみ削除できます。' using errcode = '42501';
  end if;
  delete from public.feedback_posts where id = p_id;
  if not found then raise exception '対象の投稿が見つかりません。'; end if;
end;
$$;

revoke all on function public.feedback_submit(text, text, text),
  public.feedback_list(text, integer),
  public.feedback_counts(),
  public.feedback_delete(uuid) from public, anon;
grant execute on function public.feedback_submit(text, text, text) to authenticated;
grant execute on function public.feedback_list(text, integer),
  public.feedback_counts(),
  public.feedback_delete(uuid) to authenticated;

commit;
