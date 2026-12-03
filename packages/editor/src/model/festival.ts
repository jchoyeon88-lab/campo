// 축제 오버레이(게이트 색·대기열 줄·부스 블록) 편집 동작. 모두 순수 함수다(React·지도 없음).
//
// 오버레이는 지도 데이터가 아니라 표시 전용 파일(data/campuses/<캠퍼스>/festival-overlay.json)이라
// 편집 엔진(EditState)의 되돌리기·저장 흐름에 섞지 않는다. 화면(app/useFestival.ts)이 이 함수들로 새 값을 만들고,
// 저장할 때 core의 formatFestivalOverlay로 텍스트를 만든다. 값이 이상하면 { ok: false, error }를 돌려준다.
import {
  BOOTH_CATEGORIES,
  BOOTH_COLORS,
  FESTIVAL_OVERLAY_FORMAT,
  QUEUE_DASH_M,
  QUEUE_DEFAULT_WIDTH_M,
  QUEUE_DOT_RADIUS_M,
  QUEUE_GAP_M,
  boothAreaM2,
  closeBoothRing,
  formatFestivalOverlay,
  gateLabel,
  overlayProblems,
  parseFestivalOverlay,
  roundPosition,
  type BoothCategory,
  type FestivalBooth,
  type FestivalGate,
  type FestivalOverlay,
  type FestivalQueue,
  type Position,
  type QueueSegment,
} from '@campo/core';

/** 축제 오버레이의 파일 경로: 캠퍼스 폴더 바로 아래. 지도 파일(*.geojson)이 아니다. */
export const FESTIVAL_OVERLAY_FILE = 'festival-overlay.json';

/** 편집 결과: 새 오버레이, 또는 하지 못한 이유(한국어). */
export type FestivalEdit = { ok: true; overlay: FestivalOverlay } | { ok: false; error: string };

const fail = (error: string): FestivalEdit => ({ ok: false, error });
const done = (overlay: FestivalOverlay): FestivalEdit => ({ ok: true, overlay });

/** 새 게이트에 차례로 쓰는 색(게이트마다 달라야 한다). */
export const GATE_COLORS = ['#FACC15', '#F97316', '#A855F7', '#22C55E', '#0EA5E9', '#EF4444', '#14B8A6', '#EC4899'] as const;

/** 파일 텍스트 읽기. 스키마·뜻 검사를 통과해야 값이 있고, 아니면 문제 목록만 준다. */
export function readFestivalOverlay(text: string | null | undefined): { overlay: FestivalOverlay | null; problems: string[] } {
  if (text === null || text === undefined || text.trim() === '') return { overlay: null, problems: [] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { overlay: null, problems: ['festival-overlay.json의 JSON 형식이 올바르지 않습니다.'] };
  }
  return parseFestivalOverlay(json);
}

/** 이 캠퍼스의 빈 오버레이(게이트·대기열·부스 없음). 파일이 없을 때 '새로 만들기'가 쓴다. */
export function newFestivalOverlay(campusId: string, name: string | null = null): FestivalOverlay {
  return {
    format: FESTIVAL_OVERLAY_FORMAT,
    campus_id: campusId,
    festival_id: null,
    name,
    updated_at: null,
    draft: true,
    gates: [],
    queues: [],
    booths: [],
    sources: [{ kind: 'manual', note: '편집기에서 새로 만들었습니다.' }],
  };
}

/** 저장할 텍스트. updated_at은 저장하는 날(YYYY-MM-DD)로 채운다. */
export function festivalSaveText(overlay: FestivalOverlay, today: string = new Date().toISOString().slice(0, 10)): string {
  return formatFestivalOverlay({ ...overlay, updated_at: today });
}

/** 바뀐 것이 있는지 비교할 때 쓰는 정규화 텍스트(updated_at 그대로: 날이 바뀌어도 '바뀐 것 없음'이 유지된다). */
export function festivalCanonical(overlay: FestivalOverlay): string {
  return formatFestivalOverlay(overlay);
}

/** 지금 값이 마지막으로 불러오거나 저장한 값과 다른가(텍스트 비교: 좌표 자릿수·정렬이 정규화되어 있어 흔들리지 않는다). */
export function festivalChanged(overlay: FestivalOverlay | null, savedText: string | null): boolean {
  if (!overlay) return false;
  return festivalCanonical(overlay) !== (savedText ?? '');
}

/** 저장을 막는 문제(스키마·뜻 검사). 빈 문제 목록이면 저장할 수 있다. */
export function festivalProblems(overlay: FestivalOverlay): string[] {
  return overlayProblems(overlay);
}

/** 사람이 확인해야 하는 것(초안 상태, 이름·종류를 정하지 않은 부스). 저장은 막지 않는다. */
export function festivalNotes(overlay: FestivalOverlay): string[] {
  const notes: string[] = [];
  if (overlay.draft === true) notes.push('아직 초안(draft)입니다. 확인을 마치면 "초안 확인 완료"를 눌러 주세요.');
  const unreviewed = overlay.booths.filter((b) => b.review === true);
  if (unreviewed.length > 0) notes.push(`이름·종류를 확인해야 하는 부스가 ${unreviewed.length}개 있습니다: ${unreviewed.map(boothLabel).join(', ')}`);
  const unnamed = overlay.booths.filter((b) => b.name == null || b.name === '');
  if (unnamed.length > 0) notes.push(`이름이 없는 부스가 ${unnamed.length}개 있습니다.`);
  return notes;
}

export function boothLabel(booth: FestivalBooth): string {
  const name = booth.name != null && booth.name !== '' ? booth.name : '이름 없음';
  const number = booth.number != null ? ` ${booth.number}번` : '';
  return `${name}${number}`;
}

/** 게이트 목록을 파일에 쓸 때의 순서(id 순)와 같은 목록. 화면의 고르기 목록이 쓴다. */
export function gatesOf(overlay: FestivalOverlay): FestivalGate[] {
  return [...overlay.gates].sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** 부스 색(없으면 순서대로 정해지는 색). */
export function boothColor(overlay: FestivalOverlay, booth: FestivalBooth): string {
  return booth.color ?? BOOTH_COLORS[overlay.booths.findIndex((b) => b.id === booth.id) % BOOTH_COLORS.length]!;
}

export function queueLabel(queue: FestivalQueue): string {
  return queue.label != null && queue.label !== '' ? queue.label : queue.id;
}

function replaceQueue(overlay: FestivalOverlay, id: string, next: FestivalQueue): FestivalOverlay {
  return { ...overlay, queues: overlay.queues.map((q) => (q.id === id ? next : q)) };
}

function replaceBooth(overlay: FestivalOverlay, id: string, next: FestivalBooth): FestivalOverlay {
  return { ...overlay, booths: overlay.booths.map((b) => (b.id === id ? next : b)) };
}

// ---- 게이트 ----

/** 지도에서 찍은 자리에 새 게이트를 만든다(id는 gate-a, gate-b …/ 색은 아직 안 쓰는 것). */
export function addGate(overlay: FestivalOverlay, position: Position, label?: string): FestivalEdit {
  let letter = 0;
  while (letter < 26 && overlay.gates.some((g) => g.id === `gate-${String.fromCharCode(97 + letter)}`)) letter++;
  if (letter >= 26) return fail('게이트가 너무 많습니다. 게이트 id를 직접 정리해 주세요.');
  const id = `gate-${String.fromCharCode(97 + letter)}`;
  const used = new Set(overlay.gates.map((g) => g.color.toUpperCase()));
  const color = GATE_COLORS.find((c) => !used.has(c)) ?? GATE_COLORS[overlay.gates.length % GATE_COLORS.length]!;
  const gate: FestivalGate = {
    id,
    label: label ?? `GATE ${id.slice(-1).toUpperCase()}`,
    zone: null,
    color,
    node_id: null,
    position: roundPosition(position),
  };
  return done({ ...overlay, gates: [...overlay.gates, gate] });
}

export function removeGate(overlay: FestivalOverlay, gateId: string): FestivalEdit {
  if (overlay.queues.some((q) => q.gate_id === gateId)) return fail('이 게이트로 가는 대기열이 있어 지울 수 없습니다. 대기열을 먼저 지워 주세요.');
  if (overlay.booths.some((b) => b.gate_id === gateId)) return fail('이 게이트를 가리키는 부스가 있어 지울 수 없습니다. 부스의 게이트를 먼저 바꿔 주세요.');
  if (!overlay.gates.some((g) => g.id === gateId)) return fail(`게이트 "${gateId}"를 찾을 수 없습니다.`);
  return done({ ...overlay, gates: overlay.gates.filter((g) => g.id !== gateId) });
}

export interface GatePatch {
  label?: string;
  zone?: string | null;
  color?: string;
  node_id?: string | null;
}

/** 게이트 속성. 색을 바꾸면 그 게이트의 대기열 색도 함께 바꾼다(검사가 둘이 같기를 요구한다). */
export function setGate(overlay: FestivalOverlay, gateId: string, patch: GatePatch): FestivalEdit {
  const gate = overlay.gates.find((g) => g.id === gateId);
  if (!gate) return fail(`게이트 "${gateId}"를 찾을 수 없습니다.`);
  if (patch.label !== undefined && patch.label.trim() === '') return fail('게이트 이름을 비울 수 없습니다.');
  if (patch.color !== undefined) {
    const color = patch.color.toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(color)) return fail(`색은 #RRGGBB 형식이어야 합니다: ${patch.color}`);
    const other = overlay.gates.find((g) => g.id !== gateId && g.color.toUpperCase() === color);
    if (other) return fail(`게이트 "${other.id}"가 이미 같은 색(${color})을 씁니다. 게이트마다 다른 색을 주세요.`);
    patch = { ...patch, color };
  }
  const next: FestivalGate = {
    ...gate,
    ...(patch.label !== undefined ? { label: patch.label.trim() } : {}),
    ...(patch.zone !== undefined ? { zone: patch.zone } : {}),
    ...(patch.color !== undefined ? { color: patch.color } : {}),
    ...(patch.node_id !== undefined ? { node_id: patch.node_id } : {}),
  };
  return done({
    ...overlay,
    gates: overlay.gates.map((g) => (g.id === gateId ? next : g)),
    queues: patch.color === undefined ? overlay.queues
      : overlay.queues.map((q) => (q.gate_id === gateId ? { ...q, color: patch.color! } : q)),
  });
}

// ---- 대기열 ----

export interface QueuePatch {
  label?: string | null;
  color_name?: string | null;
  width_m?: number;
  from_node_id?: string | null;
  to_node_id?: string | null;
}

export function setQueue(overlay: FestivalOverlay, queueId: string, patch: QueuePatch): FestivalEdit {
  const queue = overlay.queues.find((q) => q.id === queueId);
  if (!queue) return fail(`대기열 "${queueId}"를 찾을 수 없습니다.`);
  if (patch.width_m !== undefined && !(patch.width_m > 0 && patch.width_m <= 30)) return fail('대기열 줄 폭은 0보다 크고 30 m 이하여야 합니다.');
  return done(replaceQueue(overlay, queueId, {
    ...queue,
    ...(patch.label !== undefined ? { label: patch.label } : {}),
    ...(patch.color_name !== undefined ? { color_name: patch.color_name } : {}),
    ...(patch.width_m !== undefined ? { width_m: patch.width_m } : {}),
    ...(patch.from_node_id !== undefined ? { from_node_id: patch.from_node_id } : {}),
    ...(patch.to_node_id !== undefined ? { to_node_id: patch.to_node_id } : {}),
  }));
}

/** 구간 목록을 바꾼 대기열. 구간이 하나도 남지 않으면 대기열을 지운다. */
function withSegments(overlay: FestivalOverlay, queueId: string, segments: QueueSegment[]): FestivalEdit {
  const queue = overlay.queues.find((q) => q.id === queueId);
  if (!queue) return fail(`대기열 "${queueId}"를 찾을 수 없습니다.`);
  if (segments.length === 0) {
    return done({ ...overlay, queues: overlay.queues.filter((q) => q.id !== queueId) });
  }
  return done(replaceQueue(overlay, queueId, { ...queue, segments }));
}

const samePoint = (a: Position, b: Position) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

/**
 * 대기열 한 구간의 꼭짓점을 옮긴다. 이웃 구간과 맞닿은 끝점이면 이웃 구간의 끝점도 함께 옮겨 줄이 끊기지 않게 한다.
 */
export function moveQueueVertex(overlay: FestivalOverlay, queueId: string, segment: number, index: number, to: Position): FestivalEdit {
  const queue = overlay.queues.find((q) => q.id === queueId);
  if (!queue) return fail(`대기열 "${queueId}"를 찾을 수 없습니다.`);
  const target = queue.segments[segment];
  const from = target?.coordinates[index];
  if (!target || !from) return fail('옮길 꼭짓점을 찾을 수 없습니다.');
  const point = roundPosition(to);
  const segments = queue.segments.map((s): QueueSegment => ({ ...s, coordinates: s.coordinates.map((p): Position => [p[0], p[1]]) }));
  const here = segments[segment]!;
  here.coordinates[index] = point;
  // 앞 구간의 끝점과 같았으면 함께, 뒤 구간의 첫점과 같았으면 함께 옮긴다.
  if (index === 0 && segment > 0) {
    const prev = segments[segment - 1]!;
    const last = prev.coordinates[prev.coordinates.length - 1]!;
    if (samePoint(last, from)) prev.coordinates[prev.coordinates.length - 1] = point;
  }
  if (index === here.coordinates.length - 1 && segment + 1 < segments.length) {
    const next = segments[segment + 1]!;
    if (samePoint(next.coordinates[0]!, from)) next.coordinates[0] = point;
  }
  return done(replaceQueue(overlay, queueId, { ...queue, segments }));
}

/** 구간의 sideIndex번째 변 위에 꼭짓점을 하나 더한다. */
export function insertQueueVertex(overlay: FestivalOverlay, queueId: string, segment: number, sideIndex: number, at: Position): FestivalEdit {
  const queue = overlay.queues.find((q) => q.id === queueId);
  const target = queue?.segments[segment];
  if (!queue || !target) return fail('꼭짓점을 더할 구간을 찾을 수 없습니다.');
  if (sideIndex < 0 || sideIndex + 1 >= target.coordinates.length) return fail('꼭짓점을 더할 변을 찾을 수 없습니다.');
  const segments = queue.segments.map((s): QueueSegment => ({ ...s, coordinates: s.coordinates.map((p): Position => [p[0], p[1]]) }));
  segments[segment]!.coordinates.splice(sideIndex + 1, 0, roundPosition(at));
  return done(replaceQueue(overlay, queueId, { ...queue, segments }));
}

/** 구간의 꼭짓점 하나를 지운다. 남는 점이 2개보다 적어지면 구간을 통째로 지운다(마지막 구간이면 할 수 없다). */
export function removeQueueVertex(overlay: FestivalOverlay, queueId: string, segment: number, index: number): FestivalEdit {
  const queue = overlay.queues.find((q) => q.id === queueId);
  const target = queue?.segments[segment];
  if (!queue || !target) return fail('지울 꼭짓점을 찾을 수 없습니다.');
  if (index < 0 || index >= target.coordinates.length) return fail('지울 꼭짓점을 찾을 수 없습니다.');
  if (target.coordinates.length <= 2) {
    if (queue.segments.length <= 1) return fail('대기열의 마지막 구간은 점이 2개보다 적어질 수 없습니다. 대기열을 지우려면 왼쪽 목록에서 지워 주세요.');
    return withSegments(overlay, queueId, queue.segments.filter((_, i) => i !== segment));
  }
  const segments = queue.segments.map((s): QueueSegment => ({ ...s, coordinates: s.coordinates.map((p): Position => [p[0], p[1]]) }));
  segments[segment]!.coordinates.splice(index, 1);
  return done(replaceQueue(overlay, queueId, { ...queue, segments }));
}

/** 구간 종류를 바꾼다: 실선(line) ↔ 끊긴 곳(dashed_gap). 점선 설정은 기본값으로 채운다. */
export function toggleSegmentType(overlay: FestivalOverlay, queueId: string, segment: number): FestivalEdit {
  const queue = overlay.queues.find((q) => q.id === queueId);
  const target = queue?.segments[segment];
  if (!queue || !target) return fail('바꿀 구간을 찾을 수 없습니다.');
  const next: QueueSegment = target.type === 'line'
    ? {
      type: 'dashed_gap',
      coordinates: target.coordinates,
      dot_radius_m: QUEUE_DOT_RADIUS_M,
      dash_m: QUEUE_DASH_M,
      gap_m: QUEUE_GAP_M,
      ...(target.note != null ? { note: target.note } : {}),
    }
    : { type: 'line', coordinates: target.coordinates, ...(target.note != null ? { note: target.note } : {}) };
  const segments = queue.segments.map((s, i) => (i === segment ? next : s));
  return done(replaceQueue(overlay, queueId, { ...queue, segments }));
}

/** 구간을 두 구간으로 나눈다(같은 종류). atIndex는 앞 구간에 남는 마지막 점의 자리다. */
export function splitQueueSegment(overlay: FestivalOverlay, queueId: string, segment: number, atIndex: number): FestivalEdit {
  const queue = overlay.queues.find((q) => q.id === queueId);
  const target = queue?.segments[segment];
  if (!queue || !target) return fail('나눌 구간을 찾을 수 없습니다.');
  if (atIndex < 1 || atIndex >= target.coordinates.length - 1) {
    return fail('구간 가운데의 꼭짓점을 골라야 나눌 수 있습니다. 점이 없으면 그 자리를 눌러 하나 더하세요.');
  }
  const head = target.coordinates.slice(0, atIndex + 1);
  const tail = target.coordinates.slice(atIndex);
  const segments = [
    ...queue.segments.slice(0, segment),
    { ...target, coordinates: head } as QueueSegment,
    { ...target, coordinates: tail } as QueueSegment,
    ...queue.segments.slice(segment + 1),
  ];
  return done(replaceQueue(overlay, queueId, { ...queue, segments }));
}

/** 한 구간만 따로 있는 새 대기열을 만든다(사진 초안을 손으로 고칠 때 쓴다). */
export function addQueue(overlay: FestivalOverlay, gateId: string, coordinates: Position[]): FestivalEdit {
  const gate = overlay.gates.find((g) => g.id === gateId);
  if (!gate) return fail('대기열이 향할 게이트를 먼저 골라 주세요.');
  if (coordinates.length < 2) return fail('대기열 줄에는 점이 2개 이상 필요합니다.');
  let n = overlay.queues.length + 1;
  while (overlay.queues.some((q) => q.id === `queue-${n}`)) n++;
  const queue: FestivalQueue = {
    id: `queue-${n}`,
    gate_id: gateId,
    label: null,
    color_name: null,
    color: gate.color.toUpperCase(),
    width_m: QUEUE_DEFAULT_WIDTH_M,
    from_node_id: null,
    to_node_id: gate.node_id ?? null,
    segments: [{ type: 'line', coordinates: coordinates.map(roundPosition) }],
  };
  return done({ ...overlay, queues: [...overlay.queues, queue] });
}

export function removeQueue(overlay: FestivalOverlay, queueId: string): FestivalEdit {
  if (!overlay.queues.some((q) => q.id === queueId)) return fail(`대기열 "${queueId}"를 찾을 수 없습니다.`);
  return done({ ...overlay, queues: overlay.queues.filter((q) => q.id !== queueId) });
}

// ---- 부스 ----

export interface BoothPatch {
  name?: string | null;
  category?: BoothCategory;
  zone?: string | null;
  gate_id?: string | null;
  number?: number | null;
  color?: string | null;
  review?: boolean;
}

export function setBooth(overlay: FestivalOverlay, boothId: string, patch: BoothPatch): FestivalEdit {
  const booth = overlay.booths.find((b) => b.id === boothId);
  if (!booth) return fail(`부스 "${boothId}"를 찾을 수 없습니다.`);
  if (patch.category !== undefined && !BOOTH_CATEGORIES.includes(patch.category)) {
    return fail(`부스 종류 "${String(patch.category)}"를 모르겠습니다.`);
  }
  if (patch.gate_id != null && !overlay.gates.some((g) => g.id === patch.gate_id)) {
    return fail(`없는 게이트 "${patch.gate_id}"입니다.`);
  }
  if (patch.color != null && !/^#[0-9A-F]{6}$/i.test(patch.color)) return fail(`색은 #RRGGBB 형식이어야 합니다: ${patch.color}`);
  const next: FestivalBooth = {
    ...booth,
    ...(patch.name !== undefined ? { name: patch.name === null || patch.name.trim() === '' ? null : patch.name.trim() } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.zone !== undefined ? { zone: patch.zone } : {}),
    ...(patch.gate_id !== undefined ? { gate_id: patch.gate_id } : {}),
    ...(patch.number !== undefined ? { number: patch.number } : {}),
    ...(patch.color !== undefined ? { color: patch.color === null ? null : patch.color.toUpperCase() } : {}),
    ...(patch.review !== undefined ? { review: patch.review } : {}),
  };
  return done(replaceBooth(overlay, boothId, next));
}

/** 닫힌 링으로 맞춘 폴리곤(첫 점 = 끝 점). */
const closedRing = (polygon: readonly Position[]): Position[] => closeBoothRing(polygon.map(roundPosition));

/** 지도에서 그린 사각형(대각의 두 점) → 부스. 가로·세로가 지도 축에 나란한 블록이다. */
export function addBoothFromRectangle(overlay: FestivalOverlay, a: Position, b: Position): FestivalEdit {
  const [x1, x2] = [a[0], b[0]];
  const [y1, y2] = [a[1], b[1]];
  if (Math.abs(x1 - x2) < 1e-7 || Math.abs(y1 - y2) < 1e-7) return fail('부스 블록은 가로·세로가 있는 사각형이어야 합니다. 두 모서리를 조금 더 떨어져 찍어 주세요.');
  const ring = closedRing([[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]]);
  return withNewBooth(overlay, ring);
}

/** 가운데와 한 변 길이(m)로 만든 정사각형 부스. 지도 축에 나란하다. */
export function addBoothAt(overlay: FestivalOverlay, center: Position, sideM = 3): FestivalEdit {
  const lat = center[1];
  const dLat = sideM / 2 / 110574;
  const dLng = sideM / 2 / (111320 * Math.cos((lat * Math.PI) / 180));
  return addBoothFromRectangle(overlay, [center[0] - dLng, center[1] - dLat], [center[0] + dLng, center[1] + dLat]);
}

function withNewBooth(overlay: FestivalOverlay, ring: Position[]): FestivalEdit {
  if (boothAreaM2(ring) <= 0) return fail('부스 블록의 넓이가 0입니다. 조금 더 크게 그려 주세요.');
  let n = 1;
  while (overlay.booths.some((b) => b.id === `booth-${String(n).padStart(3, '0')}`)) n++;
  const booth: FestivalBooth = {
    id: `booth-${String(n).padStart(3, '0')}`,
    name: null,
    category: 'other',
    zone: null,
    gate_id: null,
    number: null,
    color: BOOTH_COLORS[overlay.booths.length % BOOTH_COLORS.length]!.toUpperCase(),
    polygon: ring,
    review: true,
  };
  return done({ ...overlay, booths: [...overlay.booths, booth] });
}

/** 부스 폴리곤의 꼭짓점을 옮긴다. 닫힌 링이라 첫 점과 끝 점은 함께 움직인다. */
export function moveBoothCorner(overlay: FestivalOverlay, boothId: string, index: number, to: Position): FestivalEdit {
  const booth = overlay.booths.find((b) => b.id === boothId);
  if (!booth) return fail(`부스 "${boothId}"를 찾을 수 없습니다.`);
  const ring = booth.polygon.map((p): Position => [p[0], p[1]]);
  if (index < 0 || index >= ring.length) return fail('옮길 꼭짓점을 찾을 수 없습니다.');
  const point = roundPosition(to);
  ring[index] = point;
  if (index === 0) ring[ring.length - 1] = point;
  if (index === ring.length - 1) ring[0] = point;
  return done(replaceBooth(overlay, boothId, { ...booth, polygon: ring }));
}

/** 부스 폴리곤의 변 위에 꼭짓점을 더한다(닫는 점 앞뒤를 맞춰 넣는다). */
export function insertBoothCorner(overlay: FestivalOverlay, boothId: string, side: number, at: Position): FestivalEdit {
  const booth = overlay.booths.find((b) => b.id === boothId);
  if (!booth) return fail(`부스 "${boothId}"를 찾을 수 없습니다.`);
  const ring = booth.polygon.map((p): Position => [p[0], p[1]]);
  if (side < 0 || side + 1 >= ring.length) return fail('꼭짓점을 더할 변을 찾을 수 없습니다.');
  // 닫는 변(마지막 점 → 첫 점)은 이미 같은 자리라, 첫 점 뒤에 넣는다.
  ring.splice(side + 1, 0, roundPosition(at));
  return done(replaceBooth(overlay, boothId, { ...booth, polygon: ring }));
}

/** 꼭짓점을 지운다. 꼭짓점 3개(닫는 점 빼고)보다 적어지면 거절한다. */
export function removeBoothCorner(overlay: FestivalOverlay, boothId: string, index: number): FestivalEdit {
  const booth = overlay.booths.find((b) => b.id === boothId);
  if (!booth) return fail(`부스 "${boothId}"를 찾을 수 없습니다.`);
  const ring = booth.polygon.map((p): Position => [p[0], p[1]]);
  if (ring.length <= 4) return fail('부스는 꼭짓점이 3개보다 적어질 수 없습니다. 지우려면 부스를 지워 주세요.');
  // 닫는 점(index가 마지막)은 첫 점을 지우는 것과 같다: 지운 뒤 끝 점을 새 첫 점에 다시 맞춘다.
  const at = index === ring.length - 1 ? 0 : index;
  ring.splice(at, 1);
  ring[ring.length - 1] = ring[0]!;
  return done(replaceBooth(overlay, boothId, { ...booth, polygon: ring }));
}

/** 부스를 통째로 옮긴다(미터). 동·북 방향. */
export function moveBooth(overlay: FestivalOverlay, boothId: string, eastM: number, northM: number): FestivalEdit {
  const booth = overlay.booths.find((b) => b.id === boothId);
  if (!booth) return fail(`부스 "${boothId}"를 찾을 수 없습니다.`);
  const lat = booth.polygon[0]?.[1] ?? 37.5572;
  const dLat = northM / 110574;
  const dLng = eastM / (111320 * Math.cos((lat * Math.PI) / 180));
  const polygon = booth.polygon.map((p): Position => roundPosition([p[0] + dLng, p[1] + dLat]));
  return done(replaceBooth(overlay, boothId, { ...booth, polygon }));
}

export function removeBooth(overlay: FestivalOverlay, boothId: string): FestivalEdit {
  if (!overlay.booths.some((b) => b.id === boothId)) return fail(`부스 "${boothId}"를 찾을 수 없습니다.`);
  return done({ ...overlay, booths: overlay.booths.filter((b) => b.id !== boothId) });
}

/** 초안 표시를 끈다(사람이 확인을 마쳤다). 부스의 review도 함께 끈다. */
export function markReviewed(overlay: FestivalOverlay): FestivalOverlay {
  return { ...overlay, draft: false, booths: overlay.booths.map((b) => ({ ...b, review: false })) };
}

/** 파일의 출처(sources)에 한 줄 더한다. 사진 초안을 손으로 고쳤다는 기록 등. */
export function withSourceNote(overlay: FestivalOverlay, note: string): FestivalOverlay {
  return { ...overlay, sources: [...(overlay.sources ?? []), { kind: 'manual', note }] };
}

// ---- 고르기·지도 위 편집 ----

/** 지도·목록에서 고른 하나. 대기열은 구간(segment)까지 고른다. */
export type FestivalSelection =
  | { kind: 'gate'; id: string }
  | { kind: 'queue'; id: string; segment: number }
  | { kind: 'booth'; id: string }
  /** 부스 여러 개(Shift+클릭·Shift+끌어 상자). 함께 옮기고 돌리고 정렬한다. */
  | { kind: 'booths'; ids: string[] }
  | null;

/** 고른 것의 꼭짓점들: 지도에 손잡이로 그리고, 끌기·우클릭으로 고친다. */
export interface FestivalEditable {
  kind: 'queue' | 'booth';
  id: string;
  /** 대기열이면 구간 번호. */
  segment?: number;
  /** 끌 수 있는 꼭짓점(부스는 닫는 점을 뺀 꼭짓점만). */
  points: Position[];
  /** 닫힌 링인가(부스). */
  ring: boolean;
  /** 변 목록(우클릭으로 꼭짓점을 더할 자리). 부스는 마지막 변이 닫는 변이다. */
  sides: [Position, Position][];
  /** 선 색. */
  color: string;
}

export function festivalEditable(overlay: FestivalOverlay, selection: FestivalSelection): FestivalEditable | null {
  if (!selection) return null;
  if (selection.kind === 'queue') {
    const queue = overlay.queues.find((q) => q.id === selection.id);
    const segment = queue?.segments[selection.segment];
    if (!queue || !segment) return null;
    const points = segment.coordinates;
    return {
      kind: 'queue',
      id: queue.id,
      segment: selection.segment,
      points,
      ring: false,
      sides: points.slice(0, -1).map((a, i) => [a, points[i + 1]!] as [Position, Position]),
      color: queue.color,
    };
  }
  if (selection.kind === 'booth') {
    const booth = overlay.booths.find((b) => b.id === selection.id);
    if (!booth || booth.polygon.length < 4) return null;
    const ring = closeBoothRing(booth.polygon);
    const points = ring.slice(0, -1);
    const sides: [Position, Position][] = points.map((a, i) => [a, points[(i + 1) % points.length]!] as [Position, Position]);
    return { kind: 'booth', id: booth.id, points, ring: true, sides, color: boothColor(overlay, booth) };
  }
  return null;
}

/** 화면 위 한 점(screenOf로 옮긴)이 부스 안인가(광선 교차). */
function insideScreenPolygon(screenOf: (p: Position) => { x: number; y: number }, polygon: readonly Position[], at: { x: number; y: number }): boolean {
  const pts = polygon.map(screenOf);
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.y > at.y !== b.y > at.y && at.x < ((b.x - a.x) * (at.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function screenDistanceToSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * 지도 클릭이 고를 것: 부스 안 → 대기열 줄(가까운 순) → 게이트 점.
 * `screenOf`는 지도 좌표를 화면 픽셀로 옮기는 함수(지형 3D에서도 화면에 보이는 자리로 맞춘다).
 */
export function festivalHitAt(
  overlay: FestivalOverlay,
  screenOf: (p: Position) => { x: number; y: number },
  at: { x: number; y: number },
  pickPx = 10,
): FestivalSelection {
  // 부스: 작은 부스도 고르기 쉽게 안쪽이면 고른다(안쪽이 아니면 테두리 10 px).
  for (const booth of overlay.booths) {
    const ring = closeBoothRing(booth.polygon);
    if (ring.length < 4) continue;
    if (insideScreenPolygon(screenOf, ring, at)) return { kind: 'booth', id: booth.id };
  }
  let best: FestivalSelection = null;
  let bestD = pickPx;
  for (const queue of overlay.queues) {
    queue.segments.forEach((segment, segmentIndex) => {
      const pts = segment.coordinates.map(screenOf);
      for (let i = 0; i + 1 < pts.length; i++) {
        const d = screenDistanceToSegment(at, pts[i]!, pts[i + 1]!);
        if (d <= bestD) {
          bestD = d;
          best = { kind: 'queue', id: queue.id, segment: segmentIndex };
        }
      }
    });
  }
  if (best) return best;
  for (const gate of overlay.gates) {
    if (!gate.position) continue;
    const p = screenOf(gate.position);
    if (Math.hypot(p.x - at.x, p.y - at.y) <= pickPx + 2) return { kind: 'gate', id: gate.id };
  }
  return null;
}

/** 고른 것을 사람이 읽을 이름. */
export function selectionLabel(overlay: FestivalOverlay, selection: FestivalSelection): string {
  if (!selection) return '고른 것 없음';
  if (selection.kind === 'gate') {
    const gate = overlay.gates.find((g) => g.id === selection.id);
    return gate ? `게이트 ${gateLabel(gate)}` : '게이트';
  }
  if (selection.kind === 'queue') {
    const queue = overlay.queues.find((q) => q.id === selection.id);
    return queue ? `대기열 ${queueLabel(queue)} · ${selection.segment + 1}번째 구간` : '대기열';
  }
  if (selection.kind === 'booths') return `부스 ${selection.ids.length}개`;
  const booth = overlay.booths.find((b) => b.id === selection.id);
  return booth ? `부스 ${boothLabel(booth)} (${booth.id})` : '부스';
}

/** 화면에 보여 줄 한 줄 요약. */
export function festivalSummaryText(overlay: FestivalOverlay): string {
  const gates = overlay.gates.map((g) => `${gateLabel(g)} ${g.color}`).join(' · ');
  return `게이트 ${overlay.gates.length} · 대기열 ${overlay.queues.length} · 부스 ${overlay.booths.length}${gates ? ` — ${gates}` : ''}`;
}
