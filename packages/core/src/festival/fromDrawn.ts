// 이미 그려 둔 대기열 선(보행 구간을 따라 그린 폴리라인)을 오버레이 파일로 옮긴다.
// 지도 편집기에서 그린 선은 길찾기 그래프에 섞여 있었으므로, 그 모양만 떼어 표시 전용 자료로 옮기고
// 그래프에서는 뺀다(feat/festival-separate-map의 Phase 1). 사람이 검토해야 하므로 draft: true로 만든다.
import distance from '@turf/distance';
import type { Position } from '../types.ts';
import {
  FESTIVAL_OVERLAY_FORMAT,
  QUEUE_DEFAULT_WIDTH_M,
  type FestivalGate,
  type FestivalOverlay,
  type FestivalQueue,
  type QueueSegment,
} from './types.ts';
import { roundPosition } from './overlay.ts';

/** 그린 선의 끝과 게이트가 이 거리 안이면 끝점을 게이트에 붙인다(m). */
export const DRAWN_SNAP_M = 0.5;
/** 그린 선이 게이트 앞에서 끝났을 때, 이 거리 안이면 점선으로 잇는다(m). 더 멀면 그리지 않고 알린다. */
export const DRAWN_GAP_MAX_M = 10;

export interface DrawnQueueInput {
  id: string;
  gate_id: string;
  label?: string | null;
  color_name?: string | null;
  /** 안내 이미지에서 쓰던 색. 게이트 색과 다르면 게이트 색으로 바꾸고 notes에 남긴다. */
  color?: string | null;
  width_m?: number;
  from_node_id?: string | null;
  to_node_id?: string | null;
  /** 그린 선. 어느 쪽에서 시작해도 된다(게이트에 가까운 끝을 끝점으로 본다). */
  polyline: readonly Position[];
  /** 그 게이트의 지도 좌표(게이트 지점). */
  gate_position: Position;
}

export interface DrawnOverlayInput {
  campus_id: string;
  festival_id?: string | null;
  name?: string | null;
  updated_at?: string | null;
  gates: readonly FestivalGate[];
  queues: readonly DrawnQueueInput[];
  /** 어디서 온 자료인지 남기는 문장. */
  note?: string | null;
}

export interface DrawnOverlayResult {
  overlay: FestivalOverlay;
  /** 사람이 확인해야 할 것들(한국어). */
  notes: string[];
}

/**
 * 그린 대기열들을 오버레이로 바꾼다.
 * - 선은 게이트에서 먼 쪽이 시작, 게이트가 끝이 되게 방향을 맞춘다.
 * - 끝이 게이트에서 DRAWN_SNAP_M 안이면 게이트 좌표로 붙인다.
 * - DRAWN_GAP_MAX_M 안에서 끝났으면 게이트까지 dashed_gap(점 + 점선)으로 잇는다(게이트 앞에서 줄이 끊긴 모양).
 * - 더 멀면 선을 늘이지 않고 notes에 남긴다(사람이 편집기에서 고칠 일).
 */
export function overlayFromDrawnQueues(input: DrawnOverlayInput): DrawnOverlayResult {
  const notes: string[] = [];
  const queues: FestivalQueue[] = [];
  for (const drawn of input.queues) {
    const gate = input.gates.find((g) => g.id === drawn.gate_id);
    if (!gate) {
      notes.push(`대기열 "${drawn.id}"가 가리키는 게이트 "${drawn.gate_id}"가 게이트 목록에 없습니다.`);
      continue;
    }
    const points = dedupe(drawn.polyline.map((p) => roundPosition(p)));
    if (points.length < 2) {
      notes.push(`대기열 "${drawn.id}"의 그린 선에 점이 2개 미만이라 옮기지 않았습니다.`);
      continue;
    }
    const gatePosition = roundPosition(drawn.gate_position);
    // 어느 끝이 게이트 쪽인가: 가까운 쪽을 끝으로 둔다.
    const first = points[0]!;
    const last = points[points.length - 1]!;
    const reversed = distance(first, gatePosition, { units: 'meters' }) < distance(last, gatePosition, { units: 'meters' });
    if (reversed) points.reverse();

    const segments: QueueSegment[] = [];
    const end = points[points.length - 1]!;
    const toGate = distance(end, gatePosition, { units: 'meters' });
    if (toGate <= DRAWN_SNAP_M) {
      points[points.length - 1] = gatePosition;
    }
    segments.push({ type: 'line', coordinates: points });
    if (toGate > DRAWN_SNAP_M) {
      if (toGate <= DRAWN_GAP_MAX_M) {
        segments.push({
          type: 'dashed_gap',
          coordinates: [end, gatePosition],
          note: '그린 선이 게이트 앞에서 끝나 점선으로 이었다.',
        });
        notes.push(`대기열 "${drawn.id}"의 그린 선이 게이트에서 ${toGate.toFixed(1)} m 앞에서 끝나 점선 구간으로 이었습니다.`);
      } else {
        notes.push(`대기열 "${drawn.id}"의 그린 선이 게이트에서 ${toGate.toFixed(1)} m 떨어져 끝납니다. 게이트까지 이어야 합니다.`);
      }
    }

    const color = gate.color.toUpperCase();
    if (drawn.color != null && drawn.color.toUpperCase() !== color) {
      notes.push(`대기열 "${drawn.id}"의 색 ${drawn.color}을(를) 게이트 색 ${color}(으)로 바꿨습니다(게이트별 색으로 그린다).`);
    }
    queues.push({
      id: drawn.id,
      gate_id: drawn.gate_id,
      label: drawn.label ?? null,
      color_name: drawn.color_name ?? null,
      color,
      width_m: drawn.width_m ?? QUEUE_DEFAULT_WIDTH_M,
      from_node_id: drawn.from_node_id ?? null,
      to_node_id: drawn.to_node_id ?? null,
      segments,
    });
  }

  const overlay: FestivalOverlay = {
    format: FESTIVAL_OVERLAY_FORMAT,
    campus_id: input.campus_id,
    festival_id: input.festival_id ?? null,
    name: input.name ?? null,
    updated_at: input.updated_at ?? null,
    draft: true,
    gates: input.gates.map((gate) => ({ ...gate, color: gate.color.toUpperCase() })),
    queues,
    booths: [],
    sources: [{ kind: 'drawn', note: input.note ?? null }],
  };
  return { overlay, notes };
}

/** 이웃한 같은 점을 하나로 줄인다(그리기 도구가 남기는 중복 점). */
function dedupe(points: readonly Position[]): Position[] {
  const out: Position[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (prev === undefined || distance(prev, p, { units: 'meters' }) > 1e-3) out.push(p);
  }
  return out;
}
