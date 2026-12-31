begin;

-- ご意見フォーム（旧サーバー内募集の後継）
-- 区分: realm=界域追加 / bug=不具合報告 / info=情報提供 / other=その他
-- 投稿は匿名認証ユーザーからRPC経由のみ。閲覧・削除は guide_analytics.admins の管理者のみ。
-- 写真添付: 非公開バケット feedback-images に保存し、パスの一覧を feedback_posts.image_paths に持つ。
--   枚数制限なし（1枚あたり5MBまで）。アップロードは本人のフォルダ（<auth.uid()>/...）のみ可。
--   閲覧（署名URL発行）は管理者のみ。
-- このファイルは全文をそのまま再実行してもよい（未適用・旧版適用済みどちらでも動く）。

create table if not exists public.feedback_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null,
  category text not null check (category in ('realm', 'bug', 'info', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.feedback_posts
  add column if not exists image_paths text[] not null default '{}';

-- 旧版（写真1枚・image_path列）からの移行
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'feedback_posts'
      and column_name = 'image_path'
  ) then
    update public.feedback_posts
      set image_paths = array[image_path]
      where image_path is not null and image_paths = '{}';
    alter table public.feedback_posts drop column image_path;
  end if;
end;
$$;

create index if not exists feedback_posts_category_created
  on public.feedback_posts (category, created_at desc, id);

alter table public.feedback_posts enable row level security;
revoke all on public.feedback_posts from public, anon, authenticated;

-- 管理者判定（Storageポリシーからも使うため security definer の関数にまとめる）
create or replace function public.feedback_is_admin()
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from guide_analytics.admins a where a.user_id = auth.uid());
$$;
revoke all on function public.feedback_is_admin() from public, anon;
grant execute on function public.feedback_is_admin() to authenticated;

-- 写真用バケット（非公開・1枚5MBまで・画像のみ）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feedback-images',
  'feedback-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "feedback images upload own" on storage.objects;
create policy "feedback images upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'feedback-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "feedback images read admin" on storage.objects;
create policy "feedback images read admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'feedback-images'
    and public.feedback_is_admin()
  );

drop policy if exists "feedback images delete admin or own" on storage.objects;
create policy "feedback images delete admin or own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'feedback-images'
    and (public.feedback_is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  );

-- 投稿（旧シグネチャは置き換えるため削除）
drop function if exists public.feedback_submit(text, text, text);
drop function if exists public.feedback_submit(text, text, text, text);

create or replace function public.feedback_submit(
  p_category text,
  p_title text,
  p_body text,
  p_image_paths text[] default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  new_id uuid;
begin
  if actor is null then raise exception '送信者を確認できません。'; end if;
  if p_image_paths is not null and exists (
    select 1 from unnest(p_image_paths) as p
    where p not like actor::text || '/%'
       or char_length(p) > 200
       or p !~ '\.(jpg|png|webp|gif)$'
  ) then
    raise exception '写真の指定が正しくありません。';
  end if;
  insert into public.feedback_posts (author_id, category, title, body, image_paths)
  values (actor, p_category, btrim(p_title), btrim(p_body), coalesce(p_image_paths, '{}'))
  returning id into new_id;
  return new_id;
end;
$$;

-- 一覧（戻り値に image_paths を足すため作り直す）
drop function if exists public.feedback_list(text, integer);

create or replace function public.feedback_list(p_category text, p_offset integer)
returns table (id uuid, category text, title text, body text, image_paths text[], created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from guide_analytics.admins a where a.user_id = auth.uid()) then
    raise exception '管理者のみ閲覧できます。' using errcode = '42501';
  end if;
  return query
    select f.id, f.category, f.title, f.body, f.image_paths, f.created_at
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

revoke all on function public.feedback_submit(text, text, text, text[]),
  public.feedback_list(text, integer),
  public.feedback_counts(),
  public.feedback_delete(uuid) from public, anon;
grant execute on function public.feedback_submit(text, text, text, text[]) to authenticated;
grant execute on function public.feedback_list(text, integer),
  public.feedback_counts(),
  public.feedback_delete(uuid) to authenticated;

commit;
