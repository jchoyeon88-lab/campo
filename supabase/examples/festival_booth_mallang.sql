-- 예시: 축제 지도 부스 「말랑하냥 : 수제 슬라임 공방」(booth_key = booth-mallang-slime)의 날짜별 정보
--
-- 마이그레이션이 아니다. 0009_festival_booth_entries.sql을 실행한 뒤 실기기·관리자 웹에서 부스 시트 흐름을
-- 바로 확인하려고 SQL Editor에서 손으로 한 번 실행한다. 여러 번 실행해도 같은 결과다(같은 줄을 덮어쓴다).
-- 부스 블록 자체는 data/campuses/hanyang-seoul-festival/festival-overlay.json에 있다(README.md 참고).
--
-- 하는 일
-- 1. 부스를 붙일 축제를 고른다: 공개된 축제 중 오늘을 포함하는 것 → 앞으로 가장 가까운 것 → 가장 최근 것.
--    공개된 축제가 하나도 없으면 오늘부터 사흘짜리 「예시 축제(부스 상세 확인용)」를 만든다.
-- 2. 기본값 줄(모든 날): 제목 + 블로그형 상세(글 3문단 + 사진 2장).
-- 3. 2일차 줄: 제목·상세를 그날만 바꾼다. 3일차 줄: 운영하지 않음(closed). 날짜가 그만큼 없으면 건너뛴다.
--
-- 사진: festival-booth-photos 버킷의 examples/mallang-slime-1.webp, examples/mallang-slime-2.webp
-- (supabase/examples/booth-photos/의 파일을 올린다). 주소의 앞부분(https://<프로젝트>.supabase.co)은
-- 아래 v_project_url에 적거나, 비워 두면 campus_photos에 이미 있는 사진 주소에서 찾는다.
-- 둘 다 없으면 사진 없이 글만 넣는다(앱은 https 주소만 사진으로 보인다).
--
-- 되돌리기(예시 줄 지우기):
--   delete from public.festival_booth_entries where booth_key = 'booth-mallang-slime';
--   delete from public.festivals where id = '00000000-0000-4000-8000-000000000901';  -- 이 파일이 만든 예시 축제만

do $$
declare
  v_project_url text := null;  -- 예: 'https://abcdefghijklmnop.supabase.co' (끝에 / 없이)
  v_booth constant text := 'booth-mallang-slime';
  v_festival uuid;
  v_day2 uuid;
  v_day3 uuid;
  v_photo_base text;
  v_body jsonb;
  v_body2 jsonb;
begin
  select f.id into v_festival
  from public.festivals f
  where f.is_published
  order by (current_date between f.starts_on and f.ends_on) desc,
           (f.starts_on >= current_date) desc,
           case when f.starts_on >= current_date then f.starts_on - current_date else current_date - f.ends_on end
  limit 1;

  if v_festival is null then
    v_festival := '00000000-0000-4000-8000-000000000901';
    insert into public.festivals (id, name, starts_on, ends_on, summary, is_published)
    values (v_festival, '예시 축제(부스 상세 확인용)', current_date, current_date + 2,
            '부스 시트 확인용 예시 축제입니다. 확인이 끝나면 지워 주세요.', true)
    on conflict (id) do nothing;
    insert into public.festival_days (id, festival_id, day_date, opens_at, closes_at, sort_order)
    values
      ('00000000-0000-4000-8000-000000000911', v_festival, current_date, '11:00', '22:00', 1),
      ('00000000-0000-4000-8000-000000000912', v_festival, current_date + 1, '11:00', '22:00', 2),
      ('00000000-0000-4000-8000-000000000913', v_festival, current_date + 2, '11:00', '22:00', 3)
    on conflict (id) do nothing;
  end if;

  select d.id into v_day2 from public.festival_days d where d.festival_id = v_festival
  order by d.day_date, d.sort_order offset 1 limit 1;
  select d.id into v_day3 from public.festival_days d where d.festival_id = v_festival
  order by d.day_date, d.sort_order offset 2 limit 1;

  v_project_url := nullif(rtrim(coalesce(v_project_url, ''), '/'), '');
  if v_project_url is null then
    select substring(p.full_url from '^(https://[^/]+)/storage/v1/') into v_project_url
    from public.campus_photos p
    where p.full_url ~ '^https://[^/]+/storage/v1/'
    limit 1;
  end if;
  if v_project_url is not null then
    v_photo_base := v_project_url || '/storage/v1/object/public/festival-booth-photos/examples/';
  end if;

  v_body := jsonb_build_array(
    jsonb_build_object('type', 'text', 'text',
      '애지문 사자상 앞에서 말랑하냥이 직접 만든 수제 슬라임을 소개합니다. 촉촉한 클리어 슬라임부터 사각사각한 크런치 슬라임까지, 그날그날 만든 슬라임만 준비해 두었습니다.'),
    jsonb_build_object('type', 'text', 'text',
      '원하는 색과 향, 파츠를 골라 나만의 슬라임을 만들 수 있습니다. 한 번에 4명씩 15분 정도 걸리며, 만든 슬라임은 뚜껑 있는 통에 담아 가져가실 수 있습니다.')
  );
  if v_photo_base is not null then
    v_body := v_body || jsonb_build_array(jsonb_build_object('type', 'image', 'url', v_photo_base || 'mallang-slime-1.webp',
      'width', 1280, 'height', 960, 'caption', '오늘 만든 슬라임 세 가지(예시 사진)'));
  end if;
  v_body := v_body || jsonb_build_array(jsonb_build_object('type', 'text', 'text',
    '슬라임은 손을 씻고 만져 주세요. 피부가 예민하신 분께는 장갑을 드립니다. 대기 줄은 부스 왼쪽으로 서 주세요.'));
  if v_photo_base is not null then
    v_body := v_body || jsonb_build_array(jsonb_build_object('type', 'image', 'url', v_photo_base || 'mallang-slime-2.webp',
      'width', 960, 'height', 1280, 'caption', '만들기 체험 테이블(예시 사진)'));
  end if;

  insert into public.festival_booth_entries (festival_id, booth_key, day_id, closed, title, body, is_published)
  values (v_festival, v_booth, null, false, '말랑하냥 : 수제 슬라임 공방', v_body, true)
  on conflict (festival_id, booth_key, coalesce(day_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set closed = excluded.closed, title = excluded.title, body = excluded.body, is_published = excluded.is_published;

  if v_day2 is not null then
    v_body2 := jsonb_build_array(jsonb_build_object('type', 'text', 'text',
      '2일차에는 반짝이 파츠를 무료로 더해 드립니다. 오후 3시와 6시에는 대형 슬라임 늘리기 시연도 합니다.'));
    insert into public.festival_booth_entries (festival_id, booth_key, day_id, closed, title, body, is_published)
    values (v_festival, v_booth, v_day2, false, '말랑하냥 : 반짝이 슬라임 데이', v_body2, true)
    on conflict (festival_id, booth_key, coalesce(day_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do update set closed = excluded.closed, title = excluded.title, body = excluded.body, is_published = excluded.is_published;
  end if;

  if v_day3 is not null then
    insert into public.festival_booth_entries (festival_id, booth_key, day_id, closed, title, body, is_published)
    values (v_festival, v_booth, v_day3, true, null, '[]'::jsonb, true)
    on conflict (festival_id, booth_key, coalesce(day_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do update set closed = excluded.closed, title = excluded.title, body = excluded.body, is_published = excluded.is_published;
  end if;

  raise notice '말랑하냥 예시: 축제 %, 2일차 %, 3일차 %, 사진 %', v_festival, coalesce(v_day2::text, '없음'), coalesce(v_day3::text, '없음'),
    coalesce(v_photo_base, '없음(글만 넣음)');
end $$;
