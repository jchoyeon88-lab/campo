-- 0008: 축제 오버레이 파일(festival-overlay.json)을 캠퍼스 지도 파일로 둔다
-- 축제 게이트 색·대기열 줄·부스 블록은 지도 데이터(보행망)가 아니라 표시 전용 자료지만(data/campuses/<id>/festival-overlay.json),
-- 관리자 웹 /map/ 편집기가 서버(campus_map_files)에서 읽고 저장하므로 경로 규칙을 넓힌다.
-- 0006의 check와 save_campus_map()의 경로 검사를 같은 규칙으로 바꾼다. 여러 번 실행해도 안전하다.

-- ---------------------------------------------------------------------------
-- 1. 표의 경로 check 넓히기
-- ---------------------------------------------------------------------------
alter table public.campus_map_files drop constraint if exists campus_map_files_path_format;
alter table public.campus_map_files
  add constraint campus_map_files_path_format check (
    path ~ '^(festival-overlay\.json|campus\.json|outdoor\.geojson|connections\.geojson)$'
    or path ~ '^buildings/[A-Za-z0-9]+/(building|L-?[1-9][0-9]*)\.geojson$'
  );

-- ---------------------------------------------------------------------------
-- 2. 저장 함수의 경로 검사 넓히기 (본문은 0006과 같고 정규식만 다르다)
-- ---------------------------------------------------------------------------
create or replace function public.save_campus_map(
  p_campus_id text,
  p_files jsonb,
  p_expected jsonb,
  p_prune boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_file jsonb;
  v_path text;
  v_written jsonb;
  v_removed jsonb := '[]'::jsonb;
  v_state jsonb;
begin
  if not public.is_admin() then
    raise exception '관리자 계정만 지도를 저장할 수 있습니다.' using errcode = '42501';
  end if;
  if p_campus_id is null or p_campus_id !~ '^[a-z0-9][a-z0-9-]*$' then
    raise exception '캠퍼스 id가 올바르지 않습니다: %', coalesce(p_campus_id, '(없음)') using errcode = '22023';
  end if;
  if p_files is null or jsonb_typeof(p_files) <> 'array' then
    raise exception '올릴 파일 목록이 없습니다.' using errcode = '22023';
  end if;
  if p_expected is null or jsonb_typeof(p_expected) <> 'object' then
    raise exception '불러올 때의 서버 상태가 없습니다. 새로고침(F5) 후 다시 저장해 주세요.' using errcode = '22023';
  end if;

  -- 파일마다: 경로 규칙(축제 오버레이 포함), 내용이 JSON인지
  for v_file in select value from jsonb_array_elements(p_files) loop
    v_path := v_file ->> 'path';
    if jsonb_typeof(v_file -> 'path') is distinct from 'string' or jsonb_typeof(v_file -> 'text') is distinct from 'string' then
      raise exception '파일 항목에는 path와 text 글자가 있어야 합니다.' using errcode = '22023';
    end if;
    if v_path !~ '^(festival-overlay\.json|campus\.json|outdoor\.geojson|connections\.geojson)$'
       and v_path !~ '^buildings/[A-Za-z0-9]+/(building|L-?[1-9][0-9]*)\.geojson$' then
      raise exception '지도 파일 경로 규칙에 맞지 않습니다: %', v_path using errcode = '22023';
    end if;
    begin
      perform (v_file ->> 'text')::jsonb;
    exception when others then
      raise exception '올바른 JSON이 아닙니다: %', v_path using errcode = '22023';
    end;
  end loop;
  if (select count(*) from jsonb_array_elements(p_files)) <>
     (select count(distinct value ->> 'path') from jsonb_array_elements(p_files)) then
    raise exception '같은 경로의 파일이 두 번 들어 있습니다.' using errcode = '22023';
  end if;

  -- 같은 캠퍼스 저장은 한 번에 하나씩
  perform pg_advisory_xact_lock(hashtextextended('campus_map_files:' || p_campus_id, 0));

  -- 그 사이 다른 저장이 있었는지
  if exists (
    select 1
    from (select path, updated_at from public.campus_map_files where campus_id = p_campus_id) cur
    full join (select key as path, (value #>> '{}')::timestamptz as updated_at from jsonb_each(p_expected)) seen
      using (path)
    where cur.updated_at is distinct from seen.updated_at
  ) then
    raise exception '다른 곳에서 먼저 저장했습니다. 새로고침(F5) 후 다시 저장해 주세요.' using errcode = 'PT409';
  end if;

  with incoming as (
    select value ->> 'path' as path, value ->> 'text' as text from jsonb_array_elements(p_files)
  ), saved as (
    insert into public.campus_map_files as t (campus_id, path, text)
    select p_campus_id, i.path, i.text from incoming i
    on conflict (campus_id, path) do update set text = excluded.text
      where t.text is distinct from excluded.text
    returning t.path
  )
  select coalesce(jsonb_agg(path order by path), '[]'::jsonb) into v_written from saved;

  if p_prune then
    with incoming as (
      select value ->> 'path' as path from jsonb_array_elements(p_files)
    ), gone as (
      delete from public.campus_map_files t
      where t.campus_id = p_campus_id
        and t.path like '%.geojson'
        and not exists (select 1 from incoming i where i.path = t.path)
      returning t.path
    )
    select coalesce(jsonb_agg(path order by path), '[]'::jsonb) into v_removed from gone;
  end if;

  if not exists (select 1 from public.campus_map_files where campus_id = p_campus_id and path = 'campus.json') then
    raise exception 'campus.json이 없습니다. 캠퍼스 폴더(campus.json이 든 폴더)를 올려 주세요.' using errcode = '22023';
  end if;

  select coalesce(jsonb_object_agg(path, updated_at), '{}'::jsonb) into v_state
  from public.campus_map_files where campus_id = p_campus_id;

  return jsonb_build_object('written', v_written, 'removed', v_removed, 'state', v_state);
end;
$$;

revoke all on function public.save_campus_map(text, jsonb, jsonb, boolean) from public;
revoke all on function public.save_campus_map(text, jsonb, jsonb, boolean) from anon;
grant execute on function public.save_campus_map(text, jsonb, jsonb, boolean) to authenticated;
