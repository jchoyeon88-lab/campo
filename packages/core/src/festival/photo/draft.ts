// 사진 한 장 → 축제 오버레이 초안.
//
//  1) 건물 모서리 기준점으로 사진→지도 변환을 맞춘다(plane.ts).
//  2) 게이트 색마다 칠해진 줄을 따라가(사진에서 끊긴 줄은 덩어리가 따로 나온다) 지도 좌표로 옮기고,
//     주변 건물 벽에 붙인다. 끊긴 곳은 작은 점 + 점선(dashed_gap) 구간으로 잇는다.
//  3) 부스 색 블록을 찾아 네모난 폴리곤으로 옮기고, 가장 가까운 건물 벽에 나란히 맞춘다.
//
// 결과는 바로 편집기에서 열어 고칠 수 있는 오버레이 파일 모양이다(draft: true, 부스는 review: true).
// 사진에서 확실하지 않은 것(이름·부스 번호)은 지어내지 않고 비워 둔다.
import type { Position } from '../../types.ts';
import type { LocalFrame, XY } from '../../plaza/geometry.ts';
import {
  BOOTH_COLORS,
  FESTIVAL_OVERLAY_FORMAT,
  QUEUE_DEFAULT_WIDTH_M,
  type BoothCategory,
  type FestivalBooth,
  type FestivalGate,
  type FestivalOverlay,
  type FestivalQueue,
  type PhotoAnchor,
  type QueueSegment,
} from '../types.ts';
import { closeBoothRing, roundPosition } from '../overlay.ts';
import { fitImageToMap, fitWarning, type ImageMapTransform, type TransformModel } from './plane.ts';
import { simplify, traceStrokes } from './trace.ts';
import { detectBlocks } from './blocks.ts';
import { alignRectangleToWall, prepareBuildings, snapPolyline, type BuildingOutline } from './snap.ts';
import type { RgbaImage } from './image.ts';

export interface DraftGate {
  id: string;
  label: string;
  zone?: string | null;
  color: string;
  node_id?: string | null;
  /** 지도 좌표(게이트 지점). 줄 끝을 여기에 맞춘다. */
  position: Position;
}

/** 사진에서 이 색이면 이 게이트로 가는 대기열 줄이다. */
export interface QueueColorRule {
  key: string;
  gate_id: string;
  rgb: readonly [number, number, number];
  tolerance?: number;
  /** 안내 이미지의 색 이름(주황·노랑·보라). */
  color_name?: string | null;
  label?: string | null;
  width_m?: number;
}

/** 사진에서 이 색 블록이면 이 종류의 부스다. */
export interface BoothColorRule {
  key: string;
  rgb: readonly [number, number, number];
  tolerance?: number;
  category: BoothCategory;
  name?: string | null;
  color?: string | null;
}

export interface DraftOptions {
  campus_id: string;
  festival_id?: string | null;
  name?: string | null;
  /** 캠퍼스 중심의 국소 평면(localFrame). */
  frame: LocalFrame;
  /** 주변 건물 외곽선. 줄·부스를 여기에 맞춘다. */
  buildings: readonly BuildingOutline[];
  gates: readonly DraftGate[];
  anchors: readonly PhotoAnchor[];
  queueColors: readonly QueueColorRule[];
  boothColors?: readonly BoothColorRule[];
  transformModel?: 'auto' | TransformModel;
  /** 줄의 점을 건물 벽에 붙이는 거리(m). */
  snapM?: number;
  /** 부스 사각형을 벽에 붙이는 거리(m). */
  boothSnapM?: number;
  /** 끊긴 줄을 점선으로 잇는 최대 간격(m). */
  gapBridgeM?: number;
  /** 이보다 멀리 끊긴 줄은 잇지 않는다(m). */
  maxGapM?: number;
  minStrokePixels?: number;
  /** 이보다 두꺼운 덩어리는 줄이 아니라 블록으로 본다(픽셀). */
  maxStrokeWidthPx?: number;
  minQueueLengthM?: number;
  minBoothPixels?: number;
  boothMinSideM?: number;
  /** 줄의 점을 줄이는 허용 오차(m). */
  simplifyM?: number;
  /** 줄 끝이 게이트에서 이 거리 안이면 게이트에 붙인다(m). */
  gateReachM?: number;
}

export interface DraftStats {
  anchors: number;
  residualM: number;
  queues: number;
  booths: number;
  gaps: number;
  snappedVertices: number;
  queueLengthM: number;
}

export interface DraftResult {
  /** 초안. 변환을 맞추지 못했으면 null. */
  overlay: FestivalOverlay | null;
  transform: ImageMapTransform | null;
  /** 사람에게 알릴 것들(한국어). */
  warnings: string[];
  stats: DraftStats;
}

const DEFAULTS = {
  snapM: 1.5,
  boothSnapM: 3,
  gapBridgeM: 15,
  maxGapM: 40,
  minStrokePixels: 30,
  maxStrokeWidthPx: 8,
  minQueueLengthM: 5,
  minBoothPixels: 120,
  boothMinSideM: 1,
  simplifyM: 0.5,
  gateReachM: 4,
} as const;

/**
 * 사진에서 오버레이 초안을 만든다.
 * 기준점은 사진과 지도에서 모두 아는 건물 모서리이고, 게이트 색·부스 색은 부르는 쪽이 정한다.
 */
export function draftOverlayFromPhoto(image: RgbaImage, options: DraftOptions): DraftResult {
  const warnings: string[] = [];
  const emptyStats: DraftStats = { anchors: options.anchors.length, residualM: 0, queues: 0, booths: 0, gaps: 0, snappedVertices: 0, queueLengthM: 0 };
  const fit = fitImageToMap(options.anchors, options.frame, options.transformModel === undefined ? {} : { model: options.transformModel });
  if (!fit.ok) {
    return { overlay: null, transform: null, warnings: [fit.problem], stats: emptyStats };
  }
  const transform = fit.transform;
  const warning = fitWarning(transform);
  if (warning !== null) warnings.push(warning);
  const buildings = prepareBuildings(options.frame, options.buildings);
  const gateXY = new Map<string, XY>(options.gates.map((gate) => [gate.id, options.frame.toXY(gate.position)]));

  let snappedVertices = 0;
  let gapCount = 0;
  let queueLengthTotal = 0;
  const queues: FestivalQueue[] = [];

  const strokesByKey = new Map<string, ReturnType<typeof traceStrokes>>();
  for (const rule of options.queueColors) {
    const strokes = traceStrokes(image, [{ key: rule.key, rgb: rule.rgb, ...(rule.tolerance === undefined ? {} : { tolerance: rule.tolerance }) }], {
      minPixels: options.minStrokePixels ?? DEFAULTS.minStrokePixels,
    });
    strokesByKey.set(rule.key, strokes);
  }

  for (const rule of options.queueColors) {
    const gate = options.gates.find((g) => g.id === rule.gate_id);
    const target = gateXY.get(rule.gate_id);
    if (!gate || target === undefined) {
      warnings.push(`대기열 색 "${rule.key}"가 가리키는 게이트 "${rule.gate_id}"가 없습니다.`);
      continue;
    }
    const snapM = options.snapM ?? DEFAULTS.snapM;
    const minLength = options.minQueueLengthM ?? DEFAULTS.minQueueLengthM;
    const maxWidth = options.maxStrokeWidthPx ?? DEFAULTS.maxStrokeWidthPx;
    const simplifyM = options.simplifyM ?? DEFAULTS.simplifyM;

    const candidates = (strokesByKey.get(rule.key) ?? [])
      .filter((stroke) => stroke.widthPx <= maxWidth)
      .map((stroke) => {
        const mapPoints = simplify(stroke.points.map((p) => transform.toMapXY(p)), simplifyM) as XY[];
        const snapped = snapPolyline(mapPoints, buildings, snapM);
        snappedVertices += snapped.snapped;
        return { points: snapped.points, length: polylineLength(snapped.points), pixels: stroke.pixels };
      })
      .filter((stroke) => stroke.points.length >= 2 && stroke.length >= minLength)
      .sort((a, b) => b.length - a.length);

    if (candidates.length === 0) {
      warnings.push(`대기열 색 "${rule.key}"(${rule.color_name ?? rule.key}) 줄을 사진에서 찾지 못했습니다. 색을 확인하거나 직접 그려 주세요.`);
      continue;
    }

    // 게이트에서 먼 줄부터 차례로 이어 붙인다.
    const ordered = candidates
      .map((stroke) => {
        const first = stroke.points[0]!;
        const last = stroke.points[stroke.points.length - 1]!;
        const startDist = distanceXY(first, target);
        const endDist = distanceXY(last, target);
        // 가까운 끝이 게이트 쪽이 되게 방향을 맞춘다.
        const points = startDist <= endDist ? [...stroke.points].reverse() : stroke.points;
        const near = points[points.length - 1]!;
        return { points, near, distance: distanceXY(near, target), length: stroke.length };
      })
      .sort((a, b) => b.distance - a.distance);

    const segments: QueueSegment[] = [];
    let cursor: XY | null = null;
    let bridged = 0;
    for (const stroke of ordered) {
      if (cursor === null) {
        segments.push({ type: 'line', coordinates: stroke.points.map((p) => options.frame.toPos(p[0], p[1])) });
        cursor = stroke.points[stroke.points.length - 1]!;
        continue;
      }
      const gap = distanceXY(cursor, stroke.points[0]!);
      if (gap > (options.maxGapM ?? DEFAULTS.maxGapM)) {
        warnings.push(`끊긴 대기열 줄 사이가 ${gap.toFixed(0)} m로 너무 멀어 이어 붙이지 않았습니다. 편집기에서 확인해 주세요.`);
        break;
      }
      if (gap > 0.5) {
        segments.push({
          type: 'dashed_gap',
          coordinates: [options.frame.toPos(cursor[0], cursor[1]), options.frame.toPos(stroke.points[0]![0], stroke.points[0]![1])],
          note: '사진에서 줄이 끊긴 곳',
        });
        gapCount++;
        bridged++;
      }
      segments.push({ type: 'line', coordinates: stroke.points.map((p) => options.frame.toPos(p[0], p[1])) });
      cursor = stroke.points[stroke.points.length - 1]!;
    }
    if (bridged > 0) warnings.push(`대기열 "${rule.key}"의 끊긴 곳 ${bridged}군데를 점선으로 이었습니다.`);

    // 줄 끝을 게이트에 맞춘다.
    if (cursor !== null) {
      const toGate = distanceXY(cursor, target);
      const reach = options.gateReachM ?? DEFAULTS.gateReachM;
      if (toGate <= reach) {
        const last = segments[segments.length - 1];
        if (last !== undefined && last.type === 'line' && toGate > 0.3) {
          last.coordinates = [...last.coordinates, gate.position];
        }
      } else if (toGate <= (options.maxGapM ?? DEFAULTS.maxGapM)) {
        segments.push({
          type: 'dashed_gap',
          coordinates: [options.frame.toPos(cursor[0], cursor[1]), gate.position],
          note: '게이트 앞에서 줄이 끊긴 곳',
        });
        gapCount++;
      } else {
        warnings.push(`대기열 "${rule.key}"의 줄이 게이트에서 ${toGate.toFixed(0)} m 떨어져 끝납니다. 편집기에서 게이트까지 이어 주세요.`);
      }
    }

    if (segments.length === 0) continue;
    const queue: FestivalQueue = {
      id: `queue-${gate.id}`,
      gate_id: gate.id,
      label: rule.label ?? null,
      color_name: rule.color_name ?? null,
      color: gate.color.toUpperCase(),
      width_m: rule.width_m ?? QUEUE_DEFAULT_WIDTH_M,
      from_node_id: null,
      to_node_id: gate.node_id ?? null,
      segments,
    };
    queues.push(queue);
    queueLengthTotal += polylineLength(queuePolylineXY(queue.segments, options.frame));
  }

  const booths: FestivalBooth[] = [];
  for (const [index, rule] of (options.boothColors ?? []).entries()) {
    const blocks = detectBlocks(image, [{ key: rule.key, rgb: rule.rgb, ...(rule.tolerance === undefined ? {} : { tolerance: rule.tolerance }) }], {
      minPixels: options.minBoothPixels ?? DEFAULTS.minBoothPixels,
    });
    for (const block of blocks) {
      const corners = block.corners.map((corner) => transform.toMapXY(corner)) as XY[];
      const sideA = distanceXY(corners[0]!, corners[1]!);
      const sideB = distanceXY(corners[1]!, corners[2]!);
      const minSide = options.boothMinSideM ?? DEFAULTS.boothMinSideM;
      if (Math.min(sideA, sideB) < minSide) {
        warnings.push(`부스 색 "${rule.key}"의 한 블록이 너무 작아(${Math.min(sideA, sideB).toFixed(1)} m) 넣지 않았습니다.`);
        continue;
      }
      const aligned = alignRectangleToWall(corners, buildings, options.boothSnapM ?? DEFAULTS.boothSnapM);
      const polygon = closeBoothRing(aligned.map((p) => roundPosition(options.frame.toPos(p[0], p[1]))));
      booths.push({
        id: `booth-${String(booths.length + 1).padStart(3, '0')}`,
        name: rule.name ?? null,
        category: rule.category,
        zone: null,
        gate_id: null,
        number: null,
        color: (rule.color ?? BOOTH_COLORS[(index + booths.length) % BOOTH_COLORS.length]!).toUpperCase(),
        polygon,
        review: true,
      });
    }
  }

  const overlay: FestivalOverlay = {
    format: FESTIVAL_OVERLAY_FORMAT,
    campus_id: options.campus_id,
    festival_id: options.festival_id ?? null,
    name: options.name ?? null,
    updated_at: null,
    draft: true,
    gates: options.gates.map((gate): FestivalGate => ({
      id: gate.id,
      label: gate.label,
      zone: gate.zone ?? null,
      color: gate.color.toUpperCase(),
      node_id: gate.node_id ?? null,
      position: roundPosition(gate.position),
    })),
    queues,
    booths,
    sources: [{
      kind: 'photo',
      note: '사진에서 자동으로 만든 초안입니다. 편집기에서 확인하고 고쳐 주세요.',
      photo: { width: image.width, height: image.height },
      anchors: options.anchors.map((anchor) => ({
        image: [anchor.image[0], anchor.image[1]] as [number, number],
        map: roundPosition(anchor.map),
        ...(anchor.building_id != null ? { building_id: anchor.building_id } : {}),
      })),
    }],
  };

  if (queues.length === 0) warnings.push('대기열 줄을 하나도 만들지 못했습니다. 사진의 줄 색과 기준점을 확인해 주세요.');
  if ((options.boothColors?.length ?? 0) > 0 && booths.length === 0) warnings.push('부스 블록을 하나도 찾지 못했습니다. 부스 색을 확인해 주세요.');

  return {
    overlay,
    transform,
    warnings,
    stats: {
      anchors: transform.anchors,
      residualM: transform.residualM,
      queues: queues.length,
      booths: booths.length,
      gaps: gapCount,
      snappedVertices,
      queueLengthM: queueLengthTotal,
    },
  };
}

function queuePolylineXY(segments: readonly QueueSegment[], frame: LocalFrame): XY[] {
  const out: XY[] = [];
  for (const segment of segments) for (const p of segment.coordinates) out.push(frame.toXY(p));
  return out;
}

function polylineLength(points: readonly XY[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceXY(points[i - 1]!, points[i]!);
  return total;
}

function distanceXY(a: XY, b: XY): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
