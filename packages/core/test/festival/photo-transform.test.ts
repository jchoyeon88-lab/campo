// 사진 좌표 → 지도 좌표 변환: 닮음(2점)·아핀(3점)·호모그래피(4점 이상)를 맞추고 되돌린다.
import { describe, expect, it } from 'vitest';
import { localFrame, type XY } from '../../src/plaza/geometry.ts';
import type { Position } from '../../src/types.ts';
import { fitImageToMap, fitWarning } from '../../src/festival/photo/plane.ts';
import type { PhotoAnchor } from '../../src/festival/types.ts';

const frame = localFrame([127.045, 37.5572]);
const posOf = (xy: XY): Position => frame.toPos(xy[0], xy[1]);
const anchor = (image: [number, number], map: XY): PhotoAnchor => ({ image, map: posOf(map) });
const mapAt = (transform: { toMapXY(p: readonly [number, number]): XY }, p: [number, number]): XY => transform.toMapXY(p);
const close = (a: XY, b: XY, tolerance = 1e-6): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance;

describe('fitImageToMap', () => {
  it('기준점 2곳으로 닮음변환(회전·확대·이동)을 맞춘다', () => {
    const angle = (25 * Math.PI) / 180;
    const s = 0.05;
    const t: XY = [120, 40];
    const forward = (p: XY): XY => [t[0] + s * (p[0] * Math.cos(angle) - p[1] * Math.sin(angle)), t[1] + s * (p[0] * Math.sin(angle) + p[1] * Math.cos(angle))];
    const anchors = [anchor([100, 200], forward([100, 200])), anchor([700, 300], forward([700, 300]))];
    const fit = fitImageToMap(anchors, frame);
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    expect(fit.transform.model).toBe('similarity');
    expect(fit.transform.residualM).toBeLessThan(0.01);
    expect(close(mapAt(fit.transform, [350, 260]), forward([350, 260]), 0.01)).toBe(true);
    // 되돌리기: 지도 점을 다시 사진으로 옮기면 원래 픽셀.
    const back = fit.transform.toImage(forward([350, 260]));
    expect(back![0]).toBeCloseTo(350, 3);
    expect(back![1]).toBeCloseTo(260, 3);
  });

  it('기준점 3곳으로 아핀변환(기울임 포함)을 맞춘다', () => {
    const A = [0.05, 0.012, -0.006, 0.044];
    const t: XY = [40, 900];
    const forward = (p: XY): XY => [A[0]! * p[0] + A[1]! * p[1] + t[0], A[2]! * p[0] + A[3]! * p[1] + t[1]];
    const anchors = [anchor([0, 0], forward([0, 0])), anchor([800, 0], forward([800, 0])), anchor([0, 600], forward([0, 600]))];
    const fit = fitImageToMap(anchors, frame);
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    expect(fit.transform.model).toBe('affine');
    expect(close(mapAt(fit.transform, [420, 310]), forward([420, 310]), 0.01)).toBe(true);
  });

  it('기준점 4곳 이상이면 호모그래피로 비스듬한 사진의 원근을 맞춘다', () => {
    // 지도(m) ← 사진(px) 원근 변환.
    const H = { a: 0.045, b: 0.008, c: 150, d: 0.002, e: 0.041, f: 60, g: 1.8e-5, h: -1.4e-5 };
    const forward = (p: XY): XY => {
      const w = H.g * p[0] + H.h * p[1] + 1;
      return [(H.a * p[0] + H.b * p[1] + H.c) / w, (H.d * p[0] + H.e * p[1] + H.f) / w];
    };
    const pivots: [number, number][] = [[120, 90], [760, 120], [700, 520], [160, 480], [430, 300], [620, 260]];
    const anchors = pivots.map((p) => anchor(p, forward(p)));
    const fit = fitImageToMap(anchors, frame);
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    expect(fit.transform.model).toBe('homography');
    expect(fit.transform.residualM).toBeLessThan(0.02);
    expect(close(mapAt(fit.transform, [300, 410]), forward([300, 410]), 0.05)).toBe(true);
    // 사진으로 되돌리기.
    const back = fit.transform.toImage(forward([300, 410]));
    expect(Math.hypot(back![0] - 300, back![1] - 410)).toBeLessThan(1);
  });

  it('기준점이 모자라거나 겹치거나 한 직선 위에 있으면 한국어로 알린다', () => {
    const one = fitImageToMap([anchor([10, 10], [0, 0])], frame);
    expect(one.ok).toBe(false);
    if (!one.ok) expect(one.problem).toContain('2개 이상');
    const same = fitImageToMap([anchor([10, 10], [0, 0]), anchor([10.5, 10], [10, 0])], frame);
    expect(same.ok).toBe(false);
    if (!same.ok) expect(same.problem).toContain('같은 자리');
    const line = fitImageToMap([anchor([0, 0], [0, 0]), anchor([100, 100], [5, 5]), anchor([200, 200], [10, 10])], frame);
    expect(line.ok).toBe(false);
    if (!line.ok) expect(line.problem).toContain('직선');
  });

  it('기준점 오차가 크면 확인하라는 문장을 준다', () => {
    expect(fitWarning({ residualM: 0.8, anchors: 4 })).toBeNull();
    expect(fitWarning({ residualM: 6.2, anchors: 4 })).toContain('6.2 m');
  });
});
