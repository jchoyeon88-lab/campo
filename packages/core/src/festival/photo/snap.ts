// 사진에서 옮긴 점·사각형을 주변 건물 외곽선에 맞춘다(건물 배치를 기준으로 삼는 단계).
// 줄이 건물 벽을 따라가야 하고, 부스 블록은 벽에 붙어 서는 것이 보통이기 때문이다.
import type { Position } from '../../types.ts';
import type { LocalFrame, XY } from '../../plaza/geometry.ts';

export interface BuildingOutline {
  id: string;
  name?: string | null;
  /** 건물 바깥 고리(닫힌 링). */
  ring: readonly Position[];
}

export interface BuildingShape {
  id: string;
  ring: XY[];
}

export interface SnapResult {
  xy: XY;
  /** 건물 외곽선까지의 거리(m). 맞지 않았으면 maxDistM보다 크다. */
  distance: number;
  buildingId: string | null;
}

/** 건물 외곽선을 국소 미터 평면으로 옮겨 둔다(계산을 여러 번 해도 한 번만 바꾼다). */
export function prepareBuildings(frame: LocalFrame, buildings: readonly BuildingOutline[]): BuildingShape[] {
  return buildings.map((building) => ({ id: building.id, ring: building.ring.map((p) => frame.toXY(p)) }));
}

/** 점에서 가장 가까운 건물 외곽선 위의 점. maxDistM보다 멀면 그대로 둔다. */
export function snapToBuildings(point: XY, buildings: readonly BuildingShape[], maxDistM: number): SnapResult {
  const hit = nearestOnBuildings(point, buildings);
  if (hit === null || hit.distance > maxDistM) return { xy: point, distance: hit?.distance ?? Number.POSITIVE_INFINITY, buildingId: null };
  return { xy: hit.xy, distance: hit.distance, buildingId: hit.buildingId };
}

/** 점 주변 maxDistM 안의 가장 가까운 건물 벽 방향(라디안, 0~π). 없으면 null. */
export function nearestWallAngle(point: XY, buildings: readonly BuildingShape[], maxDistM: number): number | null {
  let best: number | null = null;
  let bestDistance = maxDistM;
  for (const building of buildings) {
    for (let i = 0; i + 1 < building.ring.length; i++) {
      const a = building.ring[i]!;
      const b = building.ring[i + 1]!;
      const d = pointSegmentDistance(point, a, b);
      if (d > bestDistance) continue;
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      bestDistance = d;
      best = normalizeAngle(angle);
    }
  }
  return best;
}

/** 점마다 가까운 건물 벽으로 붙인다. 붙인 점 수를 함께 돌려준다. */
export function snapPolyline(points: readonly XY[], buildings: readonly BuildingShape[], maxDistM: number): { points: XY[]; snapped: number } {
  let snapped = 0;
  const out = points.map((point) => {
    const result = snapToBuildings(point, buildings, maxDistM);
    if (result.buildingId !== null) snapped++;
    return result.xy;
  });
  return { points: out, snapped };
}

/**
 * 부스 사각형을 건물 벽에 맞춘다: 가장 가까운 벽 방향으로 돌리고, 그 벽에 닿을 만큼 옮긴다.
 * 사각형 모양(직각·변 길이)은 그대로 둔다. maxDistM 안에 벽이 없으면 그대로 돌려준다.
 */
export function alignRectangleToWall(corners: readonly XY[], buildings: readonly BuildingShape[], maxDistM: number): XY[] {
  if (corners.length !== 4) return corners.map((c) => [c[0], c[1]] as XY);
  const nearest = nearestCornerWall(corners, buildings, maxDistM);
  if (nearest === null) return corners.map((c) => [c[0], c[1]] as XY);
  const center = centroid(corners);
  const rotated = rotateAround(corners, center, nearest.delta);
  // 돌린 뒤 가장 가까운 꼭짓점을 벽 위로 옮기고, 그만큼 사각형 전체를 평행 이동한다.
  let bestShift: XY | null = null;
  let bestDistance = maxDistM;
  for (const corner of rotated) {
    const hit = nearestOnBuildings(corner, buildings);
    if (hit !== null && hit.distance < bestDistance) {
      bestDistance = hit.distance;
      bestShift = [hit.xy[0] - corner[0], hit.xy[1] - corner[1]];
    }
  }
  if (bestShift === null) return rotated;
  return rotated.map((c) => [c[0] + bestShift![0], c[1] + bestShift![1]] as XY);
}

/** 사각형의 네 변 중 가장 가까운 벽과의 각도 차(돌릴 각)와 거리. */
function nearestCornerWall(corners: readonly XY[], buildings: readonly BuildingShape[], maxDistM: number): { delta: number; distance: number } | null {
  let best: { delta: number; distance: number } | null = null;
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    const edgeAngle = normalizeAngle(Math.atan2(b[1] - a[1], b[0] - a[0]));
    for (const building of buildings) {
      for (let k = 0; k + 1 < building.ring.length; k++) {
        const w1 = building.ring[k]!;
        const w2 = building.ring[k + 1]!;
        const wallAngle = normalizeAngle(Math.atan2(w2[1] - w1[1], w2[0] - w1[0]));
        // 사각형은 90도 돌려도 같은 모양이다: 돌릴 각을 -45~45도로 접는다.
        const delta = foldQuarterTurn(wallAngle - edgeAngle);
        const distance = pointSegmentDistance(a, w1, w2);
        if (distance > maxDistM) continue;
        if (best === null || distance < best.distance) best = { delta, distance };
      }
    }
  }
  return best;
}

function nearestOnBuildings(point: XY, buildings: readonly BuildingShape[]): { xy: XY; distance: number; buildingId: string } | null {
  let best: { xy: XY; distance: number; buildingId: string } | null = null;
  for (const building of buildings) {
    for (let i = 0; i + 1 < building.ring.length; i++) {
      const a = building.ring[i]!;
      const b = building.ring[i + 1]!;
      const xy = closestOnSegment(point, a, b);
      const d = Math.hypot(point[0] - xy[0], point[1] - xy[1]);
      if (best === null || d < best.distance) best = { xy, distance: d, buildingId: building.id };
    }
  }
  return best;
}

export function closestOnSegment(p: XY, a: XY, b: XY): XY {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const length2 = abx * abx + aby * aby;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / length2));
  return [a[0] + t * abx, a[1] + t * aby];
}

export function pointSegmentDistance(p: XY, a: XY, b: XY): number {
  const closest = closestOnSegment(p, a, b);
  return Math.hypot(p[0] - closest[0], p[1] - closest[1]);
}

/** 각도를 0~π로 접는다(선은 방향이 없으므로). */
function normalizeAngle(angle: number): number {
  let a = angle % Math.PI;
  if (a < 0) a += Math.PI;
  return a;
}

/** 사각형은 90도 돌려도 같으므로 돌릴 각을 -45~45도로 접는다. */
function foldQuarterTurn(angle: number): number {
  const quarter = Math.PI / 2;
  let a = angle % quarter;
  if (a > quarter / 2) a -= quarter;
  if (a < -quarter / 2) a += quarter;
  return a;
}

function centroid(points: readonly XY[]): XY {
  const sum = points.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]] as XY, [0, 0] as XY);
  return [sum[0] / points.length, sum[1] / points.length];
}

function rotateAround(points: readonly XY[], center: XY, angle: number): XY[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return points.map((p) => {
    const dx = p[0] - center[0];
    const dy = p[1] - center[1];
    return [center[0] + dx * cos - dy * sin, center[1] + dx * sin + dy * cos] as XY;
  });
}
