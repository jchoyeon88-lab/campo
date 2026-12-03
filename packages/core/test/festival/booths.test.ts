// 부스 편집 도구(옮기기·회전·크기·정렬·마그넷)와 배치표 사진 블록 배치, 축제 장소 이름 찾기.
import { describe, expect, it } from 'vitest';
import { localFrame } from '../../src/plaza/geometry.ts';
import type { Position } from '../../src/types.ts';
import {
  alignBooths,
  boothRect,
  boothsInBox,
  moveBooths,
  placeBlocksAt,
  polygonCenter,
  rectPolygon,
  resizeBooths,
  rotateBooths,
  snapAngleDelta,
  snapOffset,
  suggestBlockColors,
} from '../../src/festival/booths.ts';
import { detectBlocks } from '../../src/festival/photo/blocks.ts';
import { blankImage, paintRect } from '../../src/festival/photo/image.ts';
import { findFestivalPlace, festivalNameVariants, formatFestivalOverlay, parseFestivalOverlay } from '../../src/festival/overlay.ts';
import type { FestivalBooth, FestivalOverlay } from '../../src/festival/types.ts';

const ORIGIN: Position = [127.045, 37.5572];
const frame = localFrame(ORIGIN);
const pos = (x: number, y: number): Position => frame.toPos(x, y);
const xy = (p: Position) => frame.toXY(p);
const booth = (id: string, x: number, y: number, w = 3, d = 2, angle = 0): FestivalBooth => ({ id, polygon: rectPolygon(pos(x, y), w, d, angle) });
const near = (a: number, b: number, tol = 0.02) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('rect helpers', () => {
  it('rectPolygon ↔ boothRect round trip', () => {
    const ring = rectPolygon(pos(5, 5), 3, 2, 30);
    expect(ring).toHaveLength(5);
    const r = boothRect(ring)!;
    near(r.widthM, 3); near(r.depthM, 2); near(r.angleDeg, 30, 0.1);
    near(xy(r.center)[0], 5); near(xy(r.center)[1], 5);
  });
});

describe('move / rotate / resize several booths', () => {
  const booths = [booth('a', 0, 0), booth('b', 10, 0), booth('c', 50, 50)];

  it('moves only the chosen booths', () => {
    const [dLng, dLat] = [pos(2, 1)[0] - ORIGIN[0], pos(2, 1)[1] - ORIGIN[1]];
    const out = moveBooths(booths, ['a', 'b'], dLng, dLat);
    near(xy(polygonCenter(out[0]!.polygon))[0], 2); near(xy(polygonCenter(out[1]!.polygon))[0], 12);
    expect(out[2]).toBe(booths[2]);
  });

  it('rotates a group around its middle (keeps sizes, turns each booth too)', () => {
    const out = rotateBooths(booths, ['a', 'b'], 90);
    const ca = xy(polygonCenter(out[0]!.polygon));
    const cb = xy(polygonCenter(out[1]!.polygon));
    near(ca[0], 5, 0.05); near(ca[1], -5, 0.05);
    near(cb[0], 5, 0.05); near(cb[1], 5, 0.05);
    const r = boothRect(out[0]!.polygon)!;
    near(r.widthM, 3); near(Math.abs(r.angleDeg), 90, 0.2);
  });

  it('rotates one booth in place', () => {
    const out = rotateBooths(booths, ['c'], 45);
    const c = xy(polygonCenter(out[2]!.polygon));
    near(c[0], 50, 0.05); near(c[1], 50, 0.05);
    near(boothRect(out[2]!.polygon)!.angleDeg, 45, 0.2);
  });

  it('resizes keeping the middle', () => {
    const out = resizeBooths(booths, ['a'], 4, 2.5);
    const r = boothRect(out[0]!.polygon)!;
    near(r.widthM, 4); near(r.depthM, 2.5);
    near(xy(r.center)[0], 0); near(xy(r.center)[1], 0);
  });

  it('picks booths whose middle is inside a box', () => {
    expect(boothsInBox(booths, pos(-5, -5), pos(12, 5)).sort()).toEqual(['a', 'b']);
  });
});

describe('alignBooths', () => {
  it('lines booths up along their spread with the given gap', () => {
    const booths = [booth('a', 0, 0.4, 3, 2, 3), booth('b', 7, -0.3, 3, 2, -5), booth('c', 3.2, 0.1, 3, 2, 10)];
    const out = alignBooths(booths, ['a', 'b', 'c'], 0.5);
    const centers = out.map((b) => xy(polygonCenter(b.polygon)));
    const sorted = [...centers].sort((p, q) => p[0] - q[0]);
    // 폭 3 m + 간격 0.5 m = 가운데 사이 3.5 m, 모두 같은 줄(같은 y)
    near(Math.hypot(sorted[1]![0] - sorted[0]![0], sorted[1]![1] - sorted[0]![1]), 3.5, 0.05);
    near(Math.hypot(sorted[2]![0] - sorted[1]![0], sorted[2]![1] - sorted[1]![1]), 3.5, 0.05);
    const angles = out.map((b) => boothRect(b.polygon)!.angleDeg);
    near(angles[0]!, angles[1]!, 0.1); near(angles[1]!, angles[2]!, 0.1);
  });

  it('keeps each block lying the same way even when its corner order starts on the short side', () => {
    // b: 폭 2 · 깊이 3 · 90°로 적힌 블록 = 화면에서는 a와 같은 가로 3 m × 세로 2 m.
    const booths = [booth('a', 0, 0, 3, 2, 0), booth('b', 4, 0.2, 2, 3, 90)];
    const out = alignBooths(booths, ['a', 'b'], 0.5);
    const rects = out.map((b) => boothRect(b.polygon)!);
    for (const r of rects) { near(r.widthM, 3); near(r.depthM, 2); }
    near(rects[0]!.angleDeg, rects[1]!.angleDeg, 0.1);
    expect(Math.abs(rects[0]!.angleDeg)).toBeLessThan(5); // 줄 방향(거의 동쪽), 90° 뒤집히지 않음
    const [ca, cb] = out.map((b) => xy(polygonCenter(b.polygon)));
    near(Math.hypot(cb![0] - ca![0], cb![1] - ca![1]), 3.5, 0.05);
  });

  it('does nothing with fewer than two booths', () => {
    const booths = [booth('a', 0, 0)];
    expect(alignBooths(booths, ['a'])).toEqual(booths);
  });
});

describe('snap (magnet)', () => {
  it('pulls a booth onto a neighbour edge within the tolerance', () => {
    const neighbour = rectPolygon(pos(0, 0), 3, 2, 0); // x ∈ [-1.5, 1.5]
    const moving = rectPolygon(pos(3.3, 0), 3, 2, 0); // left edge at x = 1.8 → 0.3 m gap
    const off = snapOffset([moving], { rings: [neighbour] }, 0.6)!;
    expect(off).not.toBeNull();
    const moved = moving.map((p): Position => [p[0] + off[0], p[1] + off[1]]);
    near(xy(polygonCenter(moved))[0], 3, 0.02);
  });

  it('leaves it alone when nothing is near', () => {
    expect(snapOffset([rectPolygon(pos(10, 0), 3, 2, 0)], { rings: [rectPolygon(pos(0, 0), 3, 2, 0)] }, 0.6)).toBeNull();
  });

  it('angle snap to a reference within tolerance (any quarter turn)', () => {
    expect(snapAngleDelta(88, [0])).toBeCloseTo(2);
    expect(snapAngleDelta(30, [0])).toBeNull();
  });
});

describe('photo blocks placed around a spot', () => {
  it('keeps the layout, sets the scale from the block size, north up', () => {
    const image = blankImage(400, 300);
    // 블록 3개: 폭 60px, 높이 40px, 가로로 20px 간격
    paintRect(image, 40, 100, 60, 40, [0, 150, 150]);
    paintRect(image, 120, 100, 60, 40, [0, 150, 150]);
    paintRect(image, 200, 100, 60, 40, [0, 150, 150]);
    const colors = suggestBlockColors(image);
    expect(colors[0]!.rgb[1]).toBeGreaterThan(100);
    const blocks = detectBlocks(image, [{ key: 'booth', rgb: colors[0]!.rgb }]);
    expect(blocks).toHaveLength(3);
    const { polygons, metersPerPixel } = placeBlocksAt(blocks, { center: pos(100, 100), boothWidthM: 3 });
    expect(polygons).toHaveLength(3);
    near(metersPerPixel, 3 / 60, 0.003);
    const centers = polygons.map((p) => xy(polygonCenter(p))).sort((a, b) => a[0] - b[0]);
    near(centers[1]![0], 100, 0.2); near(centers[1]![1], 100, 0.2);
    near(centers[1]![0] - centers[0]![0], 4, 0.2); // 80 px * 0.05 m
    near(boothRect(polygons[0]!)!.widthM, 3, 0.2);
  });

  it('turns the layout by the photo bearing', () => {
    const image = blankImage(200, 200);
    paintRect(image, 20, 80, 40, 30, [200, 30, 30]);
    paintRect(image, 140, 80, 40, 30, [200, 30, 30]);
    const blocks = detectBlocks(image, [{ key: 'b', rgb: [200, 30, 30] }]);
    const { polygons } = placeBlocksAt(blocks, { center: pos(0, 0), boothWidthM: 4, photoUpBearingDeg: 90 });
    const centers = polygons.map((p) => xy(polygonCenter(p)));
    // 사진의 가로줄(동서)이 90° 돌면 남북 줄이 된다.
    near(centers[0]![0], centers[1]![0], 0.3);
    expect(Math.abs(centers[0]![1] - centers[1]![1])).toBeGreaterThan(5);
  });
});

describe('festival places', () => {
  const overlay: FestivalOverlay = {
    format: 'campo-festival-overlay/1',
    campus_id: 'hanyang-seoul-festival',
    gates: [{ id: 'gate-a', label: 'GATE A', color: '#FACC15', node_id: 'n_a', position: pos(0, 0) }],
    queues: [],
    booths: [{ id: 'booth-1', name: '축구 유니폼', polygon: rectPolygon(pos(5, 5), 3, 2, 0) }],
    places: [{ id: 'main-stage', label: '메인 무대(노천극장)', aliases: ['노천극장'], kind: 'stage', node_id: null, position: pos(20, 20) }],
  };

  it('splits a name with brackets into variants', () => {
    expect(festivalNameVariants('메인 무대(노천극장)')).toEqual(['메인 무대(노천극장)', '메인 무대', '노천극장']);
  });

  it('finds the stage by its label, an alias, or a part of the label', () => {
    expect(findFestivalPlace(overlay, '메인 무대(노천극장)')?.id).toBe('main-stage');
    expect(findFestivalPlace(overlay, '노천극장')?.id).toBe('main-stage');
    expect(findFestivalPlace(overlay, '메인무대')?.id).toBe('main-stage');
  });

  it('falls back to booths (middle of the block) and gates', () => {
    const b = findFestivalPlace(overlay, '축구 유니폼')!;
    expect(b.kind).toBe('booth');
    near(xy(b.position!)[0], 5); near(xy(b.position!)[1], 5);
    expect(findFestivalPlace(overlay, 'gate a')?.node_id).toBe('n_a');
    expect(findFestivalPlace(overlay, '없는 곳')).toBeNull();
  });

  it('places pass the schema and survive formatting; duplicates are problems', () => {
    const text = formatFestivalOverlay(overlay);
    const parsed = parseFestivalOverlay(JSON.parse(text));
    expect(parsed.problems).toEqual([]);
    expect(parsed.overlay!.places![0]!.aliases).toEqual(['노천극장']);
    const dup = parseFestivalOverlay(JSON.parse(formatFestivalOverlay({ ...overlay, places: [...overlay.places!, overlay.places![0]!] })));
    expect(dup.problems.some((p) => p.includes('main-stage'))).toBe(true);
    // places가 없으면 파일에도 쓰지 않는다(기존 파일 텍스트가 바뀌지 않게).
    expect(formatFestivalOverlay({ ...overlay, places: [] })).not.toContain('"places"');
  });
});
