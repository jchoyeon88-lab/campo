// 부스 블록 편집 도구의 기하(순수 함수): 여러 부스 옮기기·회전·크기 바꾸기·줄 맞춰 정렬·마그넷(스냅),
// 그리고 배치표 사진에서 찾은 블록을 지도 위 한 자리 둘레에 배치하기.
// 편집기(packages/editor)와 테스트가 같은 함수를 쓴다. 좌표는 [경도, 위도], 계산은 국소 미터 평면에서 한다.
import { localFrame, type LocalFrame } from '../plaza/geometry.ts';
import type { Position } from '../types.ts';
import type { DetectedBlock } from './photo/blocks.ts';
import type { RgbaImage } from './photo/image.ts';
import type { FestivalBooth } from './types.ts';

type XY = [number, number];

/** 정렬 버튼의 기본 간격(m). */
export const BOOTH_ALIGN_GAP_M = 0.5;
/** 마그넷이 붙는 거리(m). */
export const BOOTH_SNAP_M = 0.6;
/** 사진 배치에서 부스 한 칸의 기본 폭(m). 축제 부스 천막은 보통 3 m 안팎이다. */
export const BOOTH_DEFAULT_WIDTH_M = 3;

/** 닫는 점을 뺀 꼭짓점들. */
export function boothCorners(polygon: readonly Position[]): Position[] {
  const n = polygon.length;
  if (n >= 2 && polygon[0]![0] === polygon[n - 1]![0] && polygon[0]![1] === polygon[n - 1]![1]) return polygon.slice(0, -1);
  return [...polygon];
}

/** 꼭짓점들의 평균(가운데). */
export function polygonCenter(polygon: readonly Position[]): Position {
  const pts = boothCorners(polygon);
  if (pts.length === 0) return [0, 0];
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

const close = (pts: Position[]): Position[] => (pts.length > 0 ? [...pts, [pts[0]![0], pts[0]![1]]] : pts);

/** 여러 폴리곤 전체의 가운데(꼭짓점 평균). */
function groupCenter(polygons: readonly (readonly Position[])[]): Position {
  const pts = polygons.flatMap((p) => boothCorners(p));
  if (pts.length === 0) return [0, 0];
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

/** 네모난 부스의 크기·방향: 첫 변(0→1)이 폭, 다음 변(1→2)이 깊이. 각도는 첫 변의 방향(동쪽 0°, 반시계 +). */
export interface BoothRect {
  center: Position;
  widthM: number;
  depthM: number;
  angleDeg: number;
}

export function boothRect(polygon: readonly Position[]): BoothRect | null {
  const pts = boothCorners(polygon);
  if (pts.length < 3) return null;
  const center = polygonCenter(polygon);
  const frame = localFrame(center);
  const [a, b, c] = [frame.toXY(pts[0]!), frame.toXY(pts[1]!), frame.toXY(pts[2]!)];
  const widthM = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const depthM = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const angleDeg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return { center, widthM, depthM, angleDeg };
}

/** 가운데·폭·깊이·각도로 네모 부스 링(닫힌 5점)을 만든다. */
export function rectPolygon(center: Position, widthM: number, depthM: number, angleDeg: number): Position[] {
  const frame = localFrame(center);
  const t = (angleDeg * Math.PI) / 180;
  const ux: XY = [Math.cos(t), Math.sin(t)];
  const uy: XY = [-Math.sin(t), Math.cos(t)];
  const hw = widthM / 2;
  const hd = depthM / 2;
  const corner = (sx: number, sy: number): Position => frame.toPos(sx * hw * ux[0] + sy * hd * uy[0], sx * hw * ux[1] + sy * hd * uy[1]);
  return close([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]);
}

/** 폴리곤을 경도·위도 차만큼 옮긴다. */
export function shiftPolygon(polygon: readonly Position[], dLng: number, dLat: number): Position[] {
  return polygon.map((p): Position => [p[0] + dLng, p[1] + dLat]);
}

/** 폴리곤을 pivot 둘레로 angleDeg(반시계 +) 돌린다. */
export function rotatePolygon(polygon: readonly Position[], angleDeg: number, pivot: Position = polygonCenter(polygon)): Position[] {
  const frame = localFrame(pivot);
  const t = (angleDeg * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  return polygon.map((p) => {
    const [x, y] = frame.toXY(p);
    return frame.toPos(x * c - y * s, x * s + y * c);
  });
}

/** 네모 부스의 폭·깊이를 바꾼다(가운데·방향 그대로). 네모가 아니면(꼭짓점 4개 아님) 가운데 기준으로 비율을 늘린다. */
export function resizePolygon(polygon: readonly Position[], widthM: number, depthM: number): Position[] {
  const rect = boothRect(polygon);
  if (!rect || widthM <= 0 || depthM <= 0) return [...polygon];
  if (boothCorners(polygon).length === 4) return rectPolygon(rect.center, widthM, depthM, rect.angleDeg);
  const frame = localFrame(rect.center);
  const t = (-rect.angleDeg * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const kx = rect.widthM > 0 ? widthM / rect.widthM : 1;
  const ky = rect.depthM > 0 ? depthM / rect.depthM : 1;
  return polygon.map((p) => {
    const [x, y] = frame.toXY(p);
    const [lx, ly] = [x * c - y * s, x * s + y * c];
    const [sx, sy] = [lx * kx, ly * ky];
    return frame.toPos(sx * c + sy * s, -sx * s + sy * c);
  });
}

const pick = (booths: readonly FestivalBooth[], ids: readonly string[]) => {
  const set = new Set(ids);
  return booths.filter((b) => set.has(b.id));
};
const replace = (booths: readonly FestivalBooth[], next: ReadonlyMap<string, Position[]>): FestivalBooth[] =>
  booths.map((b) => (next.has(b.id) ? { ...b, polygon: next.get(b.id)! } : b));

/** 고른 부스들을 함께 옮긴다. */
export function moveBooths(booths: readonly FestivalBooth[], ids: readonly string[], dLng: number, dLat: number): FestivalBooth[] {
  return replace(booths, new Map(pick(booths, ids).map((b) => [b.id, shiftPolygon(b.polygon, dLng, dLat)])));
}

/** 고른 부스들을 무리의 가운데 둘레로 함께 돌린다(하나면 제자리 회전). */
export function rotateBooths(booths: readonly FestivalBooth[], ids: readonly string[], angleDeg: number): FestivalBooth[] {
  const chosen = pick(booths, ids);
  const pivot = groupCenter(chosen.map((b) => b.polygon));
  return replace(booths, new Map(chosen.map((b) => [b.id, rotatePolygon(b.polygon, angleDeg, pivot)])));
}

/** 고른 부스들의 크기를 한 번에 바꾼다. */
export function resizeBooths(booths: readonly FestivalBooth[], ids: readonly string[], widthM: number, depthM: number): FestivalBooth[] {
  return replace(booths, new Map(pick(booths, ids).map((b) => [b.id, resizePolygon(b.polygon, widthM, depthM)])));
}

/** 경도·위도 상자 안에 가운데가 있는 부스 id. */
export function boothsInBox(booths: readonly FestivalBooth[], a: Position, b: Position): string[] {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  return booths.filter((booth) => {
    const c = polygonCenter(booth.polygon);
    return c[0] >= x0 && c[0] <= x1 && c[1] >= y0 && c[1] <= y1;
  }).map((booth) => booth.id);
}

/**
 * 고른 부스들을 한 줄로 맞춘다: 모두 줄 방향 각도로 돌리고, 줄 방향으로 `gapM` 간격을 두고 차례로 붙인다.
 * 줄 방향은 고른 부스 가운데들이 가장 길게 퍼진 방향(가운데가 한 점이면 첫 부스의 폭 방향)이다.
 * 각 부스의 크기는 그대로다(줄을 따르는 변이 폭이 된다).
 */
export function alignBooths(booths: readonly FestivalBooth[], ids: readonly string[], gapM: number = BOOTH_ALIGN_GAP_M): FestivalBooth[] {
  const chosen = pick(booths, ids).map((b) => ({ booth: b, rect: boothRect(b.polygon) })).filter((x): x is { booth: FestivalBooth; rect: BoothRect } => x.rect !== null);
  if (chosen.length < 2) return [...booths];
  const origin = groupCenter(chosen.map((x) => x.booth.polygon));
  const frame = localFrame(origin);
  const centers = chosen.map((x) => frame.toXY(x.rect.center));
  // 가운데들의 주성분 방향.
  const mx = centers.reduce((s, c) => s + c[0], 0) / centers.length;
  const my = centers.reduce((s, c) => s + c[1], 0) / centers.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of centers) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const spread = sxx + syy;
  let axis = spread > 1e-6 ? 0.5 * Math.atan2(2 * sxy, sxx - syy) : (chosen[0]!.rect.angleDeg * Math.PI) / 180;
  const along = (c: XY) => c[0] * Math.cos(axis) + c[1] * Math.sin(axis);
  const order = chosen.map((x, i) => ({ ...x, c: centers[i]! })).sort((p, q) => along(p.c) - along(q.c));
  const first = order[0]!;
  axis = Math.atan2(Math.sin(axis), Math.cos(axis));
  // 부스마다 어느 변(폭·깊이)이 줄을 따르는지 따로 본다: 사진에서 만든 블록은 꼭짓점 순서가 달라 첫 변이 짧은 변일 수 있다.
  // 줄을 따르는 변 길이를 새 폭, 다른 변을 깊이로 두고 모두 줄 방향 각도로 만든다(돌아간 블록이 90° 뒤집히지 않게).
  const sides = (rect: BoothRect): { along: number; across: number } => {
    const widthAlong = Math.abs(Math.sin((rect.angleDeg * Math.PI) / 180 - axis)) < Math.SQRT1_2;
    return widthAlong ? { along: rect.widthM, across: rect.depthM } : { along: rect.depthM, across: rect.widthM };
  };
  const boothAngleDeg = (axis * 180) / Math.PI;
  const ux: XY = [Math.cos(axis), Math.sin(axis)];
  let cursor = along(first.c) - sides(first.rect).along / 2;
  const across = first.c[0] * -ux[1] + first.c[1] * ux[0];
  const next = new Map<string, Position[]>();
  for (const item of order) {
    const { along: len, across: depth } = sides(item.rect);
    const t = cursor + len / 2;
    const center = frame.toPos(t * ux[0] - across * ux[1], t * ux[1] + across * ux[0]);
    next.set(item.booth.id, rectPolygon(center, len, depth, boothAngleDeg));
    cursor += len + Math.max(0, gapM);
  }
  return replace(booths, next);
}

/** 마그넷이 붙을 대상: 다른 부스의 링, 건물 외곽선, 기준선(선분 목록). */
export interface SnapTargets {
  rings: readonly (readonly Position[])[];
}

/**
 * 마그넷: 옮긴 폴리곤들을 주변 변(다른 부스·건물 벽·기준선)에 붙인다. 옮긴 꼭짓점 → 주변 변, 주변 꼭짓점 → 옮긴 변 중
 * `tolM` 안에서 가장 가까운 짝을 찾아 그만큼 통째로 옮긴다(모양·방향은 그대로). 붙을 곳이 없으면 null.
 * 돌려주는 값은 더할 경도·위도 차다.
 */
export function snapOffset(moving: readonly (readonly Position[])[], targets: SnapTargets, tolM: number = BOOTH_SNAP_M): [number, number] | null {
  if (moving.length === 0) return null;
  const origin = groupCenter(moving);
  const frame: LocalFrame = localFrame(origin);
  const mine = moving.map((ring) => close(boothCorners(ring)).map((p) => frame.toXY(p)));
  const theirs = targets.rings.map((ring) => close(boothCorners(ring)).map((p) => frame.toXY(p)));
  let best: { d: number; v: XY } | null = null;
  const consider = (from: XY, to: XY) => {
    const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (d <= tolM && d > 1e-9 && (!best || d < best.d)) best = { d, v: [to[0] - from[0], to[1] - from[1]] };
    if (d <= 1e-9 && (!best || 0 < best.d)) best = { d: 0, v: [0, 0] };
  };
  for (const ring of mine) for (const p of ring.slice(0, -1)) for (const other of theirs) {
    for (let i = 0; i + 1 < other.length; i++) consider(p, footOn(p, other[i]!, other[i + 1]!));
  }
  for (const other of theirs) for (const p of other.slice(0, -1)) for (const ring of mine) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const foot = footOn(p, ring[i]!, ring[i + 1]!);
      consider(foot, p);
    }
  }
  const found = best as { d: number; v: XY } | null;
  if (!found || found.d === 0) return null;
  const moved = frame.toPos(found.v[0], found.v[1]);
  return [moved[0] - origin[0], moved[1] - origin[1]];
}

function footOn(p: XY, a: XY, b: XY): XY {
  const ab: XY = [b[0] - a[0], b[1] - a[1]];
  const len2 = ab[0] ** 2 + ab[1] ** 2;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / len2));
  return [a[0] + t * ab[0], a[1] + t * ab[1]];
}

/** 각도를 가장 가까운 기준 각도(주변 변 방향)에 맞출지: `tolDeg` 안이면 그 각도와의 차를 돌려준다. */
export function snapAngleDelta(angleDeg: number, references: readonly number[], tolDeg = 4): number | null {
  let best: number | null = null;
  for (const ref of references) {
    for (const k of [0, 90, 180, 270]) {
      const d = ((ref + k - angleDeg) % 360 + 540) % 360 - 180;
      if (Math.abs(d) <= tolDeg && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// 배치표 사진 → 지도 위 한 자리 둘레의 부스 블록
// ---------------------------------------------------------------------------

/** 배치표 사진에서 부스 칸이 칠해진 색을 고르는 후보: 흰·회색 바탕을 빼고 많이 쓰인 색 순서. */
export function suggestBlockColors(image: RgbaImage, max = 4): { rgb: [number, number, number]; share: number }[] {
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  const step = Math.max(1, Math.floor(Math.sqrt((image.width * image.height) / 160000)));
  let total = 0;
  for (let y = 0; y < image.height; y += step) {
    for (let x = 0; x < image.width; x += step) {
      const i = (y * image.width + x) * 4;
      const [r, g, b, a] = [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!, image.data[i + 3]!];
      if (a < 128) continue;
      total++;
      const hi = Math.max(r, g, b);
      const lo = Math.min(r, g, b);
      // 흰 바탕·회색 글자·검은 선은 부스 칸 색이 아니다.
      if (hi - lo < 40 || hi < 50) continue;
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const c = counts.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      c.n++; c.r += r; c.g += g; c.b += b;
      counts.set(key, c);
    }
  }
  return [...counts.values()]
    .filter((c) => total > 0 && c.n / total >= 0.003)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((c) => ({ rgb: [Math.round(c.r / c.n), Math.round(c.g / c.n), Math.round(c.b / c.n)] as [number, number, number], share: total > 0 ? c.n / total : 0 }));
}

export interface PlaceBlocksOptions {
  /** 배치할 자리(블록 무리의 가운데가 여기 온다). */
  center: Position;
  /** 부스 한 칸의 실제 폭(m). 사진 속 블록 긴 변의 중앙값이 이 길이가 되게 축척을 정한다. */
  boothWidthM?: number;
  /** 사진 위쪽이 가리키는 방위(도, 북 0°·시계 +). 사진이 북쪽을 위로 그린 배치표면 0. */
  photoUpBearingDeg?: number;
}

/**
 * 사진에서 찾은 블록(detectBlocks)을 지도 위 `center` 둘레에 같은 배치로 옮긴다. 축척은 블록 크기에서 정하고
 * (블록 긴 변 중앙값 = boothWidthM), 사진의 y축(아래로 +)을 지도의 북쪽(위로 +)으로 뒤집은 뒤 `photoUpBearingDeg`만큼 돌린다.
 * 각 블록은 네모(닫힌 5점)로 돌려준다. 블록이 없으면 빈 목록.
 */
export function placeBlocksAt(blocks: readonly DetectedBlock[], options: PlaceBlocksOptions): { polygons: Position[][]; metersPerPixel: number } {
  if (blocks.length === 0) return { polygons: [], metersPerPixel: 0 };
  const widths = blocks.map((b) => b.widthPx).sort((a, b) => a - b);
  const median = widths[Math.floor(widths.length / 2)]!;
  const mpp = (options.boothWidthM ?? BOOTH_DEFAULT_WIDTH_M) / Math.max(1e-6, median);
  const cx = blocks.reduce((s, b) => s + b.center[0], 0) / blocks.length;
  const cy = blocks.reduce((s, b) => s + b.center[1], 0) / blocks.length;
  // 방위(북 0°, 시계 +) → 수학 각도(동 0°, 반시계 +)에서 지도 회전량: 사진 위쪽(북)을 그 방위로 돌린다.
  const rot = (-(options.photoUpBearingDeg ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  const frame = localFrame(options.center);
  const toMap = (px: number, py: number): Position => {
    const x = (px - cx) * mpp;
    const y = -(py - cy) * mpp;
    return frame.toPos(x * c - y * s, x * s + y * c);
  };
  const polygons = blocks.map((b) => close(b.corners.map(([x, y]) => toMap(x, y))));
  return { polygons, metersPerPixel: mpp };
}
