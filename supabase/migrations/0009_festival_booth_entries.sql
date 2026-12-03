-- 0009: 축제 지도 부스 블록의 날짜별 정보(제목·블로그형 상세)와 상세 사진 버킷
--
-- 부스 블록 자체(자리·모양)는 축제 오버레이 파일(campus_map_files의 festival-overlay.json, 0008)에 있고,
-- 이 표는 그 블록의 id(booth_key)에 날짜별 제목·상세를 붙인다. 관리자 웹 축제 화면에서 입력하고 앱 부스 시트가 읽는다.
--
-- - day_id가 null인 줄: 축제 모든 날짜에 같이 쓰는 기본값(축제마다 부스마다 하나).
-- - day_id가 있는 줄: 그날만 덮어씀. closed = true면 그날은 운영하지 않음(제목·상세는 비워 둠).
-- - body: 블로그처럼 차례로 쌓는 블록 배열. [{"type":"text","text":"…"}, {"type":"image","url":"https://…","width":1280,"height":960,"caption":null}]
--
-- 여러 번 실행해도 안전하다(if not exists / drop … if exists / on conflict).

create table if not exists public.festival_booth_entries (
  id uuid primary key default gen_random_uuid(),
  festival_id uuid not null references public.festivals (id) on delete cascade,
  booth_key text not null check (booth_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' and char_length(booth_key) <= 80),
  day_id uuid references public.festival_days (id) on delete cascade,
  closed boolean not null default false,
  title text check (title is null or char_length(title) <= 120),
  body jsonb not null default '[]'::jsonb check (jsonb_typeof(body) = 'array'),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 모든 날 기본값은 닫을 수 없다(닫는 것은 날짜 줄로만).
  constraint festival_booth_entries_closed_needs_day check (not closed or day_id is not null)
);

-- 축제·부스·날짜(기본값은 null)마다 한 줄.
create unique index if not exists festival_booth_entries_key_idx
  on public.festival_booth_entries (festival_id, booth_key, coalesce(day_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists festival_booth_entries_festival_idx on public.festival_booth_entries (festival_id, booth_key);

drop trigger if exists touch_updated_at on public.festival_booth_entries;
create trigger touch_updated_at before update on public.festival_booth_entries
  for each row execute function public.touch_updated_at();

grant select on public.festival_booth_entries to anon, authenticated;
grant insert, update, delete on public.festival_booth_entries to authenticated;

alter table public.festival_booth_entries enable row level security;

-- 공개 읽기: 자기 is_published와 부모 축제가 공개된 줄만. 날짜 줄은 그 날짜가 같은 축제의 날이어야 한다.
drop policy if exists festival_booth_entries_public_read on public.festival_booth_entries;
create policy festival_booth_entries_public_read on public.festival_booth_entries
  for select to anon, authenticated
  using (is_published and exists (
    select 1 from public.festivals f
    where f.id = festival_booth_entries.festival_id and f.is_published
  ) and (day_id is null or exists (
    select 1 from public.festival_days d
    where d.id = festival_booth_entries.day_id and d.festival_id = festival_booth_entries.festival_id
  )));

-- 관리자: 읽기(비공개 포함)·쓰기·삭제 전부.
drop policy if exists festival_booth_entries_admin on public.festival_booth_entries;
create policy festival_booth_entries_admin on public.festival_booth_entries
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 상세 사진 버킷: 공개 읽기, WebP만, 한 장 2 MB까지(브라우저에서 줄여 올린다).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('festival-booth-photos', 'festival-booth-photos', true, 2097152, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists festival_booth_photos_admin_select on storage.objects;
create policy festival_booth_photos_admin_select on storage.objects
  for select to authenticated using (bucket_id = 'festival-booth-photos' and public.is_admin());

drop policy if exists festival_booth_photos_admin_insert on storage.objects;
create policy festival_booth_photos_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'festival-booth-photos' and public.is_admin());

drop policy if exists festival_booth_photos_admin_update on storage.objects;
create policy festival_booth_photos_admin_update on storage.objects
  for update to authenticated using (bucket_id = 'festival-booth-photos' and public.is_admin())
  with check (bucket_id = 'festival-booth-photos' and public.is_admin());

drop policy if exists festival_booth_photos_admin_delete on storage.objects;
create policy festival_booth_photos_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'festival-booth-photos' and public.is_admin());
