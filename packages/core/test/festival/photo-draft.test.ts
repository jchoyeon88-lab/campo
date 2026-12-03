// 사진 → 오버레이 초안 전체 흐름: 건물 기준점 → 줄·부스 옮기기 → 건물 벽에 맞추기 → 편집기에서 열 수 있는 파일.
import { describe, expect, it } from 'vitest';
import { localFrame } from '../../src/plaza/geometry.ts';
import type { Position } from '../../src/types.ts';
import { blankImage, paintLine, paintRect, type MutableRgbaImage } from '../../src/festival/photo/image.ts';
import { draftOverlayFromPhoto, type DraftGate, type DraftOptions, type QueueColorRule } from '../../src/festival/photo/draft.ts';
import { parseFestivalOverlay, queueLengthM, queuePolyline } from '../../src/festival/overlay.ts';
import { alignRectangleToWall, prepareBuildings } from '../../src/festival/photo/snap.ts';
import type { PhotoAnchor } from '../../src/festival/types.ts';
import distance from '@turf/distance';

const frame = localFrame([127.045, 37.5572]);
const posOf = (x: number, y: number): Position => frame.toPos(x, y);
/** 지도 1 m = 사진 8 px. 지도 (0,0)은 사진 (400,700). */
const px = (x: number, y: number): [number, number] => [400 + 8 * x, 700 - 8 * y];

const BUILDING = { id: 'b1', name: '정몽구미래자동차연구센터', ring: [posOf(0, 0), posOf(40, 0), posOf(40, 30), posOf(0, 30), posOf(0, 0)] };
const anchors: PhotoAnchor[] = [[0, 0], [40, 0], [40, 30], [0, 30]].map(([x, y]) => ({ image: px(x!, y!), map: posOf(x!, y!), building_id: 'b1' }));

const GATES: DraftGate[] = [
  { id: 'gate-a', label: 'GATE A', zone: '한양존', color: '#FACC15', node_id: 'n_gate_a', position: posOf(50, 25) },
  { id: 'gate-b', label: 'GATE B', zone: '한양존', color: '#F97316', node_id: 'n_gate_b', position: posOf(50, 12) },
];
const ORANGE_RGB: [number, number, number] = [255, 140, 0];
const TEAL_RGB: [number, number, number] = [0, 150, 150];

const ORANGE_QUEUE: QueueColorRule = { key: 'orange', gate_id: 'gate-b', rgb: ORANGE_RGB, color_name: '주황', label: '백남학술정보관 쪽 대기열' };

function options(extra: Partial<DraftOptions> = {}): DraftOptions {
  return {
    campus_id: 'hanyang-seoul-festival',
    festival_id: 'orum-2026',
    frame,
    buildings: [BUILDING],
    gates: GATES,
    anchors,
    queueColors: [ORANGE_QUEUE],
    ...extra,
  };
}

/** 벽(x=40)에서 1 m 떨어진 세로 줄을 그리고 게이트로 꺾는 사진. */
function photoWithQueue(): MutableRgbaImage {
  const image = blankImage(1000, 800);
  paintLine(image, ...px(41, 27), ...px(41, 17), ORANGE_RGB, 2);
  paintLine(image, ...px(41, 17), ...px(50, 12), ORANGE_RGB, 2);
  return image;
}

describe('사진에서 대기열 초안', () => {
  it('줄을 지도로 옮기고 건물 벽에 붙여 게이트까지 잇는다', () => {
    const result = draftOverlayFromPhoto(photoWithQueue(), options());
    expect(result.overlay).not.toBeNull();
    expect(result.warnings).toEqual([]);
    const overlay = result.overlay!;
    expect(parseFestivalOverlay(overlay).problems).toEqual([]);
    expect(result.transform?.model).toBe('homography');
    expect(result.transform?.residualM).toBeLessThan(0.05);

    expect(overlay.queues).toHaveLength(1);
    const queue = overlay.queues[0]!;
    expect(queue.gate_id).toBe('gate-b');
    expect(queue.color).toBe('#F97316');
    expect(queue.color_name).toBe('주황');
    expect(queue.to_node_id).toBe('n_gate_b');

    // 벽에 붙였다: 줄의 세로 부분은 x = 40.
    const line = queuePolyline(queue).map((p) => frame.toXY(p));
    const wallPoints = line.filter((p) => p[1] > 18);
    expect(wallPoints.length).toBeGreaterThan(0);
    for (const p of wallPoints) expect(Math.abs(p[0] - 40)).toBeLessThan(0.2);
    // 끝은 게이트.
    const end = line[line.length - 1]!;
    expect(Math.hypot(end[0] - 50, end[1] - 12)).toBeLessThan(0.2);
    expect(queueLengthM(queue)).toBeGreaterThan(18);
    expect(queueLengthM(queue)).toBeLessThan(26);
    expect(result.stats.snappedVertices).toBeGreaterThan(0);
    expect(queue.segments.some((segment) => segment.type === 'dashed_gap')).toBe(false);
  });

  it('사진에서 줄이 끊긴 곳은 점 + 점선 구간으로 잇는다', () => {
    const image = blankImage(1000, 800);
    paintLine(image, ...px(41, 27), ...px(41, 20), ORANGE_RGB, 2);
    paintLine(image, ...px(41, 16), ...px(41, 12), ORANGE_RGB, 2);
    paintLine(image, ...px(41, 12), ...px(50, 12), ORANGE_RGB, 2);
    const result = draftOverlayFromPhoto(image, options({ gapBridgeM: 10 }));
    const queue = result.overlay!.queues[0]!;
    const gaps = queue.segments.filter((segment) => segment.type === 'dashed_gap');
    expect(gaps).toHaveLength(1);
    expect(gaps[0]!.coordinates).toHaveLength(2);
    expect(queue.segments[0]!.type).toBe('line');
    expect(result.stats.gaps).toBe(1);
    // 끊긴 구간은 4 m 안쪽이다(벽에 붙은 x는 그대로).
    const [a, b] = gaps[0]!.coordinates.map((p) => frame.toXY(p));
    expect(distance(gaps[0]!.coordinates[0]!, gaps[0]!.coordinates[1]!, { units: 'meters' })).toBeGreaterThan(2.5);
    expect(Math.abs(a![0] - 40)).toBeLessThan(0.2);
    expect(Math.abs(b![0] - 40)).toBeLessThan(0.2);
    expect(result.warnings.some((w) => w.includes('점선'))).toBe(true);
  });

  it('부스 블록을 네모 폴리곤으로 옮기고 가까운 벽에 나란히 붙인다', () => {
    const image = photoWithQueue();
    paintRect(image, ...px(41.5, 10), 32, 24, TEAL_RGB); // 지도 4 m × 3 m, 벽에서 1.5 m
    const result = draftOverlayFromPhoto(image, options({ boothColors: [{ key: 'goods', rgb: TEAL_RGB, category: 'goods' }] }));
    expect(result.overlay!.booths).toHaveLength(1);
    expect(result.warnings).toEqual([]);
    const booth = result.overlay!.booths[0]!;
    expect(booth.category).toBe('goods');
    expect(booth.review).toBe(true);
    expect(booth.polygon).toHaveLength(5);
    expect(parseFestivalOverlay(result.overlay!).problems).toEqual([]);
    const corners = booth.polygon.map((p) => frame.toXY(p));
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    // 벽(x=40)에 붙었다.
    expect(Math.min(...xs)).toBeGreaterThan(39.5);
    expect(Math.min(...xs)).toBeLessThan(40.5);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(3.4);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(4.6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2.4);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(3.6);
  });

  it('기준점이 모자라면 초안 없이 이유를 알린다', () => {
    const result = draftOverlayFromPhoto(photoWithQueue(), options({ anchors: anchors.slice(0, 1) }));
    expect(result.overlay).toBeNull();
    expect(result.warnings[0]).toContain('기준점');
  });

  it('게이트로 이어지지 않는 색은 만들지 않고 알린다', () => {
    const image = blankImage(600, 400);
    const result = draftOverlayFromPhoto(image, options());
    expect(result.overlay!.queues).toEqual([]);
    expect(result.warnings.some((w) => w.includes('찾지 못했습니다'))).toBe(true);
  });

  it('부스 사각형은 가장 가까운 벽 방향으로 돌려 붙는다', () => {
    const buildings = prepareBuildings(frame, [BUILDING]);
    // 벽(x=40)에서 2 m 떨어진, 20도 기울어진 사각형.
    const angle = (20 * Math.PI) / 180;
    const center = [43, 8] as const;
    const corners = [[-2, -1.5], [2, -1.5], [2, 1.5], [-2, 1.5]].map(([dx, dy]) => {
      const x = center[0] + dx! * Math.cos(angle) - dy! * Math.sin(angle);
      const y = center[1] + dx! * Math.sin(angle) + dy! * Math.cos(angle);
      return [x, y] as [number, number];
    });
    const aligned = alignRectangleToWall(corners, buildings, 3);
    const xs = aligned.map((p) => p[0]);
    // 벽에 닿았다.
    expect(Math.min(...xs)).toBeGreaterThan(39.7);
    expect(Math.min(...xs)).toBeLessThan(40.3);
    // 직각 사각형의 넓이가 그대로다.
    const area = (a: [number, number], b: [number, number], c: [number, number]) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    expect(area(aligned[0]!, aligned[1]!, aligned[3]!)).toBeCloseTo(12, 0);
  });
});
