import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  blocksOf, boothPhotoPath, boothStatus, boothsFromOverlayText, cleanBlocks, dayLabels, draftFromRows, draftWarnings, moveBlock, planSave, removeAt,
  type BoothDraft, type BoothEntryRow,
} from '../src/lib/boothEntries.ts';

const row = (over: Partial<BoothEntryRow>): BoothEntryRow => ({ id: 'r', festival_id: 'f1', booth_key: 'booth-1', day_id: null, closed: false, title: null, body: [], is_published: true, ...over });

describe('overlay booths', () => {
  it('lists booths by number then name, skipping bad ones', () => {
    const text = JSON.stringify({ booths: [
      { id: 'b-c', name: '다', polygon: [] }, { id: 'b-2', number: 2, name: '유니폼', zone: '한마당' }, { id: 'b-1', number: 1 }, { name: 'no id' }, 5,
    ] });
    expect(boothsFromOverlayText(text)).toEqual([
      { id: 'b-1', label: '1번', zone: null }, { id: 'b-2', label: '2번 유니폼', zone: '한마당' }, { id: 'b-c', label: '다', zone: null },
    ]);
    expect(boothsFromOverlayText('{bad')).toEqual([]);
    expect(boothsFromOverlayText(null)).toEqual([]);
  });
});

describe('blocks', () => {
  it('reads, cleans, moves and removes blocks', () => {
    const blocks = blocksOf([{ type: 'text', text: ' 안녕 ' }, { type: 'text', text: '  ' }, { type: 'image', url: 'https://x/a.webp', width: 10, height: 5, caption: ' ' }, { type: 'image' }, null]);
    expect(blocks).toHaveLength(3);
    expect(cleanBlocks(blocks)).toEqual([{ type: 'text', text: '안녕' }, { type: 'image', url: 'https://x/a.webp', width: 10, height: 5, caption: null }]);
    expect(moveBlock([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveBlock([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(removeAt([1, 2, 3], 1)).toEqual([1, 3]);
  });
});

describe('draft ↔ rows', () => {
  const rows = [
    row({ id: 'base', title: '기본', body: [{ type: 'text', text: '소개' }] }),
    row({ id: 'd2', day_id: 'd2', title: '사인회' }),
    row({ id: 'd3', day_id: 'd3', closed: true }),
    row({ id: 'other', booth_key: 'booth-2', title: '다른 부스' }),
  ];

  it('builds the edit state per day', () => {
    const d = draftFromRows(rows, 'booth-1', ['d1', 'd2', 'd3']);
    expect(d.base).toEqual({ title: '기본', body: [{ type: 'text', text: '소개' }] });
    expect([d.days['d1']!.mode, d.days['d2']!.mode, d.days['d3']!.mode]).toEqual(['same', 'override', 'closed']);
    expect(d.published).toBe(true);
    expect(draftFromRows([], 'booth-9', ['d1']).published).toBe(true);
  });

  it('plans updates, inserts and removals only for this booth', () => {
    const d = draftFromRows(rows, 'booth-1', ['d1', 'd2', 'd3']);
    const edited: BoothDraft = { ...d, days: { d1: { mode: 'closed', title: '', body: [] }, d2: { mode: 'same', title: '', body: [] }, d3: { mode: 'override', title: '마지막 날', body: [] } } };
    const plan = planSave('f1', edited, rows);
    expect(plan.remove).toEqual(['d2']);
    expect(plan.update.map((r) => [r.id, r.closed, r.title])).toEqual([['base', false, '기본'], ['d3', false, '마지막 날']]);
    expect(plan.insert.map((r) => [r.day_id, r.closed, r.title, r.body])).toEqual([['d1', true, null, []]]);
  });

  it('removes the base row when emptied and skips empty overrides', () => {
    const d: BoothDraft = { boothKey: 'booth-1', published: false, base: { title: ' ', body: [{ type: 'text', text: '' }] }, days: { d2: { mode: 'override', title: '', body: [] } } };
    const plan = planSave('f1', d, rows);
    expect(plan.remove.sort()).toEqual(['base', 'd2']);
    expect(plan.insert).toEqual([]);
    expect(draftWarnings(d, { d2: '2일차' })).toEqual(['제목이나 상세가 없어 앱에는 부스 이름·위치만 보입니다.', '2일차: 덮어쓸 내용이 없어 기본값을 그대로 씁니다.']);
  });

  it('sets is_published on every written row', () => {
    const d: BoothDraft = { boothKey: 'new', published: false, base: { title: '새 부스', body: [] }, days: {} };
    expect(planSave('f1', d, rows).insert).toEqual([{ festival_id: 'f1', booth_key: 'new', day_id: null, closed: false, title: '새 부스', body: [], is_published: false }]);
  });
});

describe('labels and paths', () => {
  it('numbers days by date', () => {
    expect(dayLabels([{ id: 'b', day_date: '2026-05-21' }, { id: 'a', day_date: '2026-05-20' }])).toEqual([{ id: 'a', label: '1일차', date: '2026-05-20' }, { id: 'b', label: '2일차', date: '2026-05-21' }]);
  });
  it('photo path and status text', () => {
    expect(boothPhotoPath('f1', 'booth-1', 'a'.repeat(64))).toBe(`f1/booth-1/${'a'.repeat(20)}.webp`);
    expect(boothStatus([], 'x')).toBe('정보 없음');
    expect(boothStatus([row({}), row({ day_id: 'd1' })], 'booth-1')).toBe('기본값 · 날짜별 1일');
    expect(boothStatus([row({ day_id: 'd1', is_published: false })], 'booth-1')).toBe('기본값 없음 · 날짜별 1일 · 비공개');
  });
});

describe('예시 부스 말랑하냥(festival-overlay.json + supabase/examples/festival_booth_mallang.sql)', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const overlayText = read('../../data/campuses/hanyang-seoul-festival/festival-overlay.json');
  const fixture = JSON.parse(read('../../apps/app/test/fixtures/mallangBoothRows.json')) as { festival_days: { id: string }[]; festival_booth_entries: BoothEntryRow[] };

  it('관리자 부스 목록에 오버레이의 예시 부스가 보인다', () => {
    expect(boothsFromOverlayText(overlayText)).toContainEqual({ id: 'booth-mallang-slime', label: '1번 말랑하냥 : 수제 슬라임 공방', zone: '애지문·사자상 앞' });
  });

  it('SQL로 넣은 줄을 편집 상태로 읽는다(기본값 + 2일차 다르게)', () => {
    const rows = fixture.festival_booth_entries.map((r) => ({ ...r, body: blocksOf(r.body) }));
    const dayIds = fixture.festival_days.map((d) => d.id);
    const draft = draftFromRows(rows, 'booth-mallang-slime', dayIds);
    expect(draft.published).toBe(true);
    expect(draft.base.title).toBe('말랑하냥 : 수제 슬라임 공방');
    expect(draft.base.body.filter((b) => b.type === 'image')).toHaveLength(2);
    expect(draft.days[dayIds[0]!]!.mode).toBe('same');
    expect(draft.days[dayIds[1]!]).toMatchObject({ mode: 'override', title: '말랑하냥 : 반짝이 슬라임 데이' });
    expect(draftWarnings(draft, { [dayIds[0]!]: '1일차', [dayIds[1]!]: '2일차' })).toEqual([]);
    expect(boothStatus(rows, 'booth-mallang-slime')).toBeTruthy();
  });
});
