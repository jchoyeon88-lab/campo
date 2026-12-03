// 축제 부스 편집 도구(여러 개 고르기·함께 옮기기·회전·크기·정렬·마그넷), 축제 장소, 장소 이름으로 자리 찾기.
import { describe, expect, it } from 'vitest';
import { boothRect, localFrame, polygonCenter, rectPolygon, type FestivalOverlay, type Position } from '@campo/core';
import { festivalEditGeoJSON } from '../src/map/festivalLayers.ts';
import { readFestivalOverlay, festivalSaveText, selectionLabel } from '../src/model/festival.ts';
import {
  addBoothPolygons, addPlace, alignBoothsIn, boxSelectBooths, findLocationSpot, moveBoothsBy, nearestWallAngle, removeBooths, removePlace,
  resizeBoothsTo, rotateBoothsBy, selectedBoothIds, selectionOfBooths, setBoothsAngle, setPlace, snapMove, snapRotation, snapTargetsFor, toggleBooth,
} from '../src/model/festivalBooths.ts';

const ORIGIN: Position = [127.045, 37.5572];
const frame = localFrame(ORIGIN);
const pos = (x: number, y: number): Position => frame.toPos(x, y);
const xy = (p: Position) => frame.toXY(p);
const near = (a: number, b: number, tol = 0.05) => expect(Math.abs(a - b)).toBeLessThan(tol);

const OVERLAY: FestivalOverlay = {
  format: 'campo-festival-overlay/1',
  campus_id: 'hanyang-seoul-festival',
  gates: [{ id: 'gate-a', label: 'GATE A', color: '#FACC15', node_id: null, position: pos(0, -20) }],
  queues: [{ id: 'queue-a', gate_id: 'gate-a', color: '#FACC15', segments: [{ type: 'line', coordinates: [pos(-10, -5), pos(30, -5)] }] }],
  booths: [
    { id: 'b1', polygon: rectPolygon(pos(0, 0), 3, 2, 0) },
    { id: 'b2', polygon: rectPolygon(pos(5, 0.3), 3, 2, 4) },
    { id: 'b3', polygon: rectPolygon(pos(40, 40), 3, 2, 0) },
  ],
};
const ok = (edit: ReturnType<typeof moveBoothsBy>): FestivalOverlay => {
  if (!edit.ok) throw new Error(edit.error);
  return edit.overlay;
};
const centerOf = (o: FestivalOverlay, id: string) => xy(polygonCenter(o.booths.find((b) => b.id === id)!.polygon));

describe('여러 부스 고르기', () => {
  it('Shift+클릭으로 더하고 빼며, 하나면 부스 하나 고르기가 된다', () => {
    let sel = toggleBooth(null, 'b1');
    expect(sel).toEqual({ kind: 'booth', id: 'b1' });
    sel = toggleBooth(sel, 'b2');
    expect(sel).toEqual({ kind: 'booths', ids: ['b1', 'b2'] });
    expect(selectedBoothIds(sel)).toEqual(['b1', 'b2']);
    expect(toggleBooth(sel, 'b1')).toEqual({ kind: 'booth', id: 'b2' });
    expect(selectionOfBooths([])).toBeNull();
    expect(selectedBoothIds({ kind: 'gate', id: 'gate-a' })).toEqual([]);
    expect(selectionLabel(OVERLAY, sel)).toBe('부스 2개');
  });

  it('상자 고르기(더하기 포함)', () => {
    expect(boxSelectBooths(OVERLAY, pos(-5, -5), pos(10, 5), null, false)).toEqual({ kind: 'booths', ids: ['b1', 'b2'] });
    expect(boxSelectBooths(OVERLAY, pos(35, 35), pos(45, 45), { kind: 'booth', id: 'b1' }, true)).toEqual({ kind: 'booths', ids: ['b1', 'b3'] });
  });

  it('여러 개를 고르면 손잡이 없이 고른 블록만 강조한다', () => {
    const fc = festivalEditGeoJSON(OVERLAY, { kind: 'booths', ids: ['b1', 'b3'] });
    expect(fc.features).toHaveLength(2);
    expect(fc.features.every((f) => f.properties?.['role'] === 'highlight')).toBe(true);
  });
});

describe('함께 옮기기·돌리기·크기·정렬', () => {
  it('함께 옮기기', () => {
    const d = pos(2, 1);
    const out = ok(moveBoothsBy(OVERLAY, ['b1', 'b2'], d[0] - ORIGIN[0], d[1] - ORIGIN[1]));
    near(centerOf(out, 'b1')[0], 2); near(centerOf(out, 'b2')[0], 7);
    expect(out.booths[2]).toEqual(OVERLAY.booths[2]);
  });

  it('묶음 회전은 가운데를 중심으로, 각도 맞추기는 제자리에서', () => {
    const rotated = ok(rotateBoothsBy(OVERLAY, ['b1', 'b3'], 90));
    near(centerOf(rotated, 'b1')[0], 40, 0.1); near(centerOf(rotated, 'b1')[1], 0, 0.1);
    const set = ok(setBoothsAngle(OVERLAY, ['b1', 'b2'], 30));
    near(boothRect(set.booths[0]!.polygon)!.angleDeg, 30, 0.2);
    near(boothRect(set.booths[1]!.polygon)!.angleDeg, 30, 0.2);
    near(centerOf(set, 'b2')[0], 5, 0.05);
    expect(rotateBoothsBy(OVERLAY, ['b1'], Number.NaN).ok).toBe(false);
  });

  it('크기(한쪽만 바꾸기 포함)와 범위 검사', () => {
    const out = ok(resizeBoothsTo(OVERLAY, ['b1'], 4, null));
    const r = boothRect(out.booths[0]!.polygon)!;
    near(r.widthM, 4); near(r.depthM, 2);
    expect(resizeBoothsTo(OVERLAY, ['b1'], 0, null).ok).toBe(false);
    expect(resizeBoothsTo(OVERLAY, [], 3, 2).ok).toBe(false);
  });

  it('간격 맞춰 자동 정렬(2개 이상)', () => {
    const out = ok(alignBoothsIn(OVERLAY, ['b1', 'b2'], 0.5));
    const [a, b] = [centerOf(out, 'b1'), centerOf(out, 'b2')];
    near(Math.hypot(b[0] - a[0], b[1] - a[1]), 3.5, 0.05);
    expect(alignBoothsIn(OVERLAY, ['b1'], 0.5).ok).toBe(false);
    expect(alignBoothsIn(OVERLAY, ['b1', 'b2'], -1).ok).toBe(false);
  });

  it('여러 개 지우기', () => {
    expect(ok(removeBooths(OVERLAY, ['b1', 'b2'])).booths.map((b) => b.id)).toEqual(['b3']);
  });
});

describe('마그넷', () => {
  it('이웃 부스 변에 붙는다(다른 부스·기준선·건물 벽이 대상)', () => {
    const targets = snapTargetsFor(OVERLAY, ['b3'], [[pos(100, 100), pos(110, 100)]]);
    expect(targets).toHaveLength(2 + 1 + 1);
    // b3를 b1 왼쪽 0.3 m 틈 자리로 끈다 → 딱 붙어 가운데가 x = -3.
    const want = pos(-3.3, 0);
    const from = polygonCenter(OVERLAY.booths[2]!.polygon);
    const [dLng, dLat] = snapMove(OVERLAY, ['b3'], want[0] - from[0], want[1] - from[1], snapTargetsFor(OVERLAY, ['b3']));
    const moved = ok(moveBoothsBy(OVERLAY, ['b3'], dLng, dLat));
    near(centerOf(moved, 'b3')[0], -3, 0.03);
  });

  it('붙을 곳이 없으면 그대로', () => {
    expect(snapMove(OVERLAY, ['b3'], 0, 0, snapTargetsFor(OVERLAY, ['b3']))).toEqual([0, 0]);
  });

  it('돌릴 때 이웃 방향(4° 안)에 맞춘다', () => {
    expect(snapRotation(ok(setBoothsAngle(OVERLAY, ['b2'], 3)), ['b2'])).toBeCloseTo(-3, 1);
    expect(snapRotation(ok(setBoothsAngle(OVERLAY, ['b2'], 30)), ['b2'])).toBeNull();
  });
});

describe('축제 장소', () => {
  it('더하고 고치고 지우며 파일 검사를 통과한다', () => {
    let o = ok(addPlace(OVERLAY, '메인 무대(노천극장)', pos(20, 20)));
    expect(o.places![0]).toMatchObject({ id: 'stage-1', label: '메인 무대(노천극장)', kind: 'stage' });
    o = ok(setPlace(o, 'stage-1', { aliases: ['노천극장', ' 노천극장 ', ''] }));
    expect(o.places![0]!.aliases).toEqual(['노천극장']);
    expect(readFestivalOverlay(festivalSaveText(o)).problems).toEqual([]);
    expect(addPlace(o, '  ', null).ok).toBe(false);
    expect(setPlace(o, 'stage-1', { label: '' }).ok).toBe(false);
    expect(ok(removePlace(o, 'stage-1')).places).toEqual([]);
  });
});

describe('장소 이름으로 자리 찾기와 사진 블록 놓기', () => {
  const hall = [pos(-10, 10), pos(10, 10), pos(10, 30), pos(-10, 30), pos(-10, 10)];
  const candidates = [{ name: '학생회관', ring: hall }, { name: '한마당', position: pos(50, 50) }, { name: '메인 무대(노천극장)', aliases: ['노천극장'], position: pos(0, 80) }];

  it('이름 그대로·별칭·"앞"', () => {
    expect(findLocationSpot('한마당', candidates)?.position).toEqual(pos(50, 50));
    expect(findLocationSpot('노천극장', candidates)?.position).toEqual(pos(0, 80));
    const front = findLocationSpot('학생회관 앞', candidates, pos(0, -100))!;
    expect(front.front).toBe(true);
    near(xy(front.position)[0], 0, 0.1); near(xy(front.position)[1], 4, 0.1); // 남쪽 벽(y = 10)에서 바깥 6 m
    const middle = findLocationSpot('학생회관', candidates)!;
    near(xy(middle.position)[1], 20, 0.1);
    expect(findLocationSpot('없는 건물 앞', candidates)).toBeNull();
    expect(findLocationSpot('  ', candidates)).toBeNull();
  });

  it('가장 가까운 벽 방향', () => {
    near(Math.abs(nearestWallAngle(hall, pos(0, 4))!), 0, 0.5);
    near(Math.abs(nearestWallAngle(hall, pos(14, 20))!), 90, 0.5);
  });

  it('사진 블록을 확인 필요 부스로 더하고 id를 돌려준다', () => {
    const { edit, ids } = addBoothPolygons(OVERLAY, [rectPolygon(pos(60, 0), 3, 2, 0), rectPolygon(pos(64, 0), 3, 2, 0)], '한마당');
    const out = ok(edit);
    expect(ids).toEqual(['booth-001', 'booth-002']);
    expect(out.booths.slice(-2).map((b) => [b.id, b.zone, b.review])).toEqual([['booth-001', '한마당', true], ['booth-002', '한마당', true]]);
    expect(addBoothPolygons(OVERLAY, []).edit.ok).toBe(false);
  });
});
