create table if not exists public.community_skill_builds (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references auth.users(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 1 and 40),
 share_code text not null check (char_length(share_code) <= 4000 and share_code ~ '^HTSK1\.[A-Za-z0-9_-]+$'),
 techniques text[] not null check (cardinality(techniques) = 4),
 secrets text[] not null check (cardinality(secrets) = 4),
 created_at timestamptz not null default now(),
 unique (techniques, secrets)
);
create table if not exists public.community_skill_comments (
 id uuid primary key default gen_random_uuid(),
 build_id uuid not null references public.community_skill_builds on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null check (char_length(btrim(body)) between 1 and 1000),
 created_at timestamptz not null default now()
);
create table if not exists public.community_skill_votes (
 build_id uuid not null references public.community_skill_builds on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 value smallint not null check (value in (-1,1)),
 primary key (build_id, author_id)
);
create index if not exists community_skill_comments_build on public.community_skill_comments(build_id, created_at);
alter table public.community_skill_builds enable row level security;
alter table public.community_skill_comments enable row level security;
alter table public.community_skill_votes enable row level security;
revoke all on public.community_skill_builds, public.community_skill_comments, public.community_skill_votes from public, anon, authenticated;

create or replace function public.community_skill_list(order_by text, page_offset int)
returns table(id uuid, title text, share_code text, created_at timestamptz, good bigint, bad bigint, my_vote smallint, mine boolean)
language sql stable security definer set search_path = '' as $$
 select b.id,b.title,b.share_code,b.created_at,coalesce(v.good,0),coalesce(v.bad,0),v.my_vote,
        coalesce(b.author_id=auth.uid(),false)
 from public.community_skill_builds b
 left join (
   select build_id, count(*) filter(where value=1) good, count(*) filter(where value=-1) bad,
          max(value) filter(where author_id=auth.uid()) my_vote
   from public.community_skill_votes group by build_id
 ) v on v.build_id=b.id
 order by case when order_by='good' then coalesce(v.good,0) end desc,
          case when order_by='old' then b.created_at end asc,
          b.created_at desc,b.id
 limit 21 offset greatest(page_offset,0);
$$;

create or replace function public.community_skill_read_comments(build uuid)
returns table(id uuid, body text, mine boolean)
language sql stable security definer set search_path = '' as $$
 select c.id,c.body,coalesce(c.author_id=auth.uid(),false)
  from public.community_skill_comments c join public.community_skill_builds b on b.id=c.build_id
 where c.build_id=build and c.author_id=b.author_id order by c.created_at,c.id;
$$;

create or replace function public.community_skill_explanation(build uuid)
returns text language sql stable security definer set search_path = '' as $$
 select string_agg(c.body, chr(10)||chr(10) order by c.created_at,c.id)
 from public.community_skill_comments c join public.community_skill_builds b on b.id=c.build_id
 where c.build_id=build and c.author_id=b.author_id;
$$;

revoke all on function public.community_skill_explanation(uuid) from public;
grant execute on function public.community_skill_explanation(uuid) to anon,authenticated;

create or replace function public.community_skill_publish(post_title text, code text, tech text[], secret text[], comment text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); target uuid; added boolean; payload jsonb;
begin
 if actor is null then raise exception 'Anonymous session required'; end if;
 if cardinality(tech) is distinct from 4 or cardinality(secret) is distinct from 4
    or (select count(distinct id) from unnest(tech||secret) as ids(id) where id ~ '^[0-9]+$')<>8
    or length(code)>4000 or code !~ '^HTSK1\.[A-Za-z0-9_-]+$' then
   raise exception '戦技と秘術をそれぞれ4つ選んでください。';
 end if;
 payload:=convert_from(decode(translate(substr(code,7),'-_','+/')||repeat('=',(4-length(substr(code,7))%4)%4),'base64'),'UTF8')::jsonb;
 if payload->'t' is distinct from to_jsonb(tech) or payload->'p' is distinct from to_jsonb(secret) then
   raise exception '共有コードと編成が一致しません。';
 end if;
 insert into public.community_skill_builds(author_id,title,share_code,techniques,secrets)
 values(actor,post_title,code,tech,secret)
 on conflict (techniques,secrets) do nothing returning id into target;
 added:=found;
 if not added then
   raise exception '同じ編成はすでに投稿されています。';
 end if;
 if coalesce(btrim(comment),'')<>'' then
   insert into public.community_skill_comments(build_id,author_id,body) values(target,actor,btrim(comment));
 end if;
 return added;
end;
$$;

create or replace function public.community_skill_write(build uuid, action text, value int default null, message text default null, comment_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); owner uuid;
begin
 if actor is null then raise exception 'Anonymous session required'; end if;
 select author_id into owner from public.community_skill_builds where id=build for update;
 if not found then raise exception '編成が見つかりません。'; end if;
 case action
 when 'vote' then
   if value not in (-1,1) or value is null then raise exception 'Invalid vote'; end if;
   delete from public.community_skill_votes v where v.build_id=build and v.author_id=actor and v.value=community_skill_write.value;
   if not found then
     insert into public.community_skill_votes values(build,actor,value)
     on conflict (build_id,author_id) do update set value=excluded.value;
   end if;
 when 'delete_build' then
   if owner<>actor then raise exception '自分の編成のみ削除できます。'; end if;
   if exists(select 1 from public.community_skill_comments where build_id=build and author_id<>actor) then
     raise exception '他の人の既存コメントが付いた編成は削除できません。';
   end if;
   delete from public.community_skill_builds where id=build;
 else raise exception 'Invalid action';
 end case;
end;
$$;

revoke all on function public.community_skill_list(text,int), public.community_skill_read_comments(uuid) from public;
grant execute on function public.community_skill_list(text,int), public.community_skill_read_comments(uuid) to anon,authenticated;
revoke all on function public.community_skill_publish(text,text,text[],text[],text), public.community_skill_write(uuid,text,int,text,uuid) from public,anon;
grant execute on function public.community_skill_publish(text,text,text[],text[],text), public.community_skill_write(uuid,text,int,text,uuid) to authenticated;
