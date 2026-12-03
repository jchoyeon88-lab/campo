// 축제 부스 편집 도구(축제 토글이 켜졌을 때): 여러 개 고르기, 함께 옮기기·돌리기·크기, 간격 맞춰 정렬, 마그넷(붙이기),
// 축제 장소(메인 무대 등), 장소 이름으로 자리를 찾아 배치표 사진 블록을 그 둘레에 자동으로 놓기.
// 계산은 @campo/core의 festival/booths.ts가 하고, 여기서는 오버레이 단위 편집(FestivalEdit)으로 감싼다. 순수 함수만.
import {
  BOOTH_COLORS,
  BOOTH_SNAP_M,
  alignBooths,
  boothRect,
  boothsInBox,
  closeBoothRing,
  festivalNameKey,
  moveBooths,
  polygonCenter,
  rectPolygon,
  resizeBooths,
  rotateBooths,
  snapAngleDelta,
  snapOffset,
  type FestivalBooth,
  type FestivalOverlay,
  type FestivalPlace,
  type Position,
} from '@campo/core';
import type { FestivalEdit, FestivalSelection } from './festival.ts';

const done = (overlay: FestivalOverlay): FestivalEdit => ({ ok: true, overlay });
const fail = (error: string): FestivalEdit => ({ ok: false, error });
const round = (p: Position): Position => [Math.round(p[0] * 1e8) / 1e8, Math.round(p[1] * 1e8) / 1e8];
const roundBooth = (b: FestivalBooth): FestivalBooth => ({ ...b, polygon: closeBoothRing(b.polygon.map(round)) });

// ---- 고르기 ----

/** 고른 부스 id들(부스 하나·여러 개). 다른 것을 골랐으면 빈 목록. */
export function selectedBoothIds(selection: FestivalSelection): string[] {
  if (selection?.kind === 'booth') return [selection.id];
  if (selection?.kind === 'booths') return selection.ids;
  return [];
}

/** id 목록 → 고르기(0개면 없음, 1개면 부스 하나 — 이름·꼭짓점 편집이 보인다). */
export function selectionOfBooths(ids: readonly string[]): FestivalSelection {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return null;
  if (unique.length === 1) return { kind: 'booth', id: unique[0]! };
  return { kind: 'booths', ids: unique };
}

/** Shift+클릭: 그 부스를 고르기에 더하거나 뺀다. */
export function toggleBooth(selection: FestivalSelection, id: string): FestivalSelection {
  const ids = selectedBoothIds(selection);
  return selectionOfBooths(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
}

/** Shift+끌어 상자: 상자 안(가운데 기준) 부스를 고른다. `add`면 지금 고른 것에 더한다. */
export function boxSelectBooths(overlay: FestivalOverlay, a: Position, b: Position, selection: FestivalSelection, add: boolean): FestivalSelection {
  const inside = boothsInBox(overlay.booths, a, b);
  return selectionOfBooths(add ? [...selectedBoothIds(selection), ...inside] : inside);
}

// ---- 함께 고치기 ----

function withBooths(overlay: FestivalOverlay, ids: readonly string[], change: (booths: FestivalBooth[]) => FestivalBooth[]): FestivalEdit {
  if (ids.length === 0) return fail('부스를 먼저 고르세요.');
  const missing = ids.find((id) => !overlay.booths.some((b) => b.id === id));
  if (missing) return fail(`부스 "${missing}"를 찾을 수 없습니다.`);
  const set = new Set(ids);
  return done({ ...overlay, booths: change(overlay.booths).map((b) => (set.has(b.id) ? roundBooth(b) : b)) });
}

export const moveBoothsBy = (overlay: FestivalOverlay, ids: readonly string[], dLng: number, dLat: number): FestivalEdit =>
  withBooths(overlay, ids, (booths) => moveBooths(booths, ids, dLng, dLat));

/** 고른 부스를 함께 돌린다(여럿이면 묶음 가운데, 하나면 제자리). 각도는 시계 반대 방향 +. */
export function rotateBoothsBy(overlay: FestivalOverlay, ids: readonly string[], angleDeg: number): FestivalEdit {
  if (!Number.isFinite(angleDeg)) return fail('각도는 숫자로 넣어 주세요.');
  return withBooths(overlay, ids, (booths) => rotateBooths(booths, ids, angleDeg));
}

/** 각 부스를 제자리에서 같은 각도(지도 동쪽 기준, 시계 반대 +)로 맞춘다. */
export function setBoothsAngle(overlay: FestivalOverlay, ids: readonly string[], angleDeg: number): FestivalEdit {
  if (!Number.isFinite(angleDeg)) return fail('각도는 숫자로 넣어 주세요.');
  const set = new Set(ids);
  return withBooths(overlay, ids, (booths) => booths.map((b) => {
    if (!set.has(b.id)) return b;
    const r = boothRect(b.polygon);
    return r ? { ...b, polygon: rectPolygon(r.center, r.widthM, r.depthM, angleDeg) } : b;
  }));
}

/** 크기(m). 하나만 바꾸려면 다른 쪽에 null. 여럿이면 각자 가운데를 지키고 같은 크기가 된다. */
export function resizeBoothsTo(overlay: FestivalOverlay, ids: readonly string[], widthM: number | null, depthM: number | null): FestivalEdit {
  for (const v of [widthM, depthM]) if (v !== null && (!Number.isFinite(v) || v <= 0.2 || v > 50)) return fail('크기는 0.2~50 m 사이로 넣어 주세요.');
  const set = new Set(ids);
  return withBooths(overlay, ids, (booths) => booths.map((b) => {
    if (!set.has(b.id)) return b;
    const r = boothRect(b.polygon);
    if (!r) return b;
    return resizeBooths([b], [b.id], widthM ?? r.widthM, depthM ?? r.depthM)[0]!;
  }));
}

/** 고른 부스(2개 이상)를 퍼진 방향으로 한 줄로 세우고 간격(m)을 맞춘다. 각도도 하나로 맞춘다. */
export function alignBoothsIn(overlay: FestivalOverlay, ids: readonly string[], gapM: number): FestivalEdit {
  if (ids.length < 2) return fail('정렬하려면 부스를 2개 이상 고르세요(Shift+클릭 또는 Shift+끌기).');
  if (!Number.isFinite(gapM) || gapM < 0 || gapM > 20) return fail('간격은 0~20 m 사이로 넣어 주세요.');
  return withBooths(overlay, ids, (booths) => alignBooths(booths, ids, gapM));
}

export function removeBooths(overlay: FestivalOverlay, ids: readonly string[]): FestivalEdit {
  if (ids.length === 0) return fail('부스를 먼저 고르세요.');
  const set = new Set(ids);
  return done({ ...overlay, booths: overlay.booths.filter((b) => !set.has(b.id)) });
}

// ---- 마그넷 ----

/** 마그넷이 붙는 대상: 다른 부스 테두리, 대기열 줄(기준선), 건물 벽. */
export function snapTargetsFor(overlay: FestivalOverlay, movingIds: readonly string[], buildingRings: readonly (readonly Position[])[] = []): Position[][] {
  const moving = new Set(movingIds);
  const rings: Position[][] = overlay.booths.filter((b) => !moving.has(b.id)).map((b) => closeBoothRing(b.polygon));
  for (const q of overlay.queues) for (const s of q.segments) if (s.coordinates.length >= 2) rings.push(s.coordinates.map((p): Position => [p[0], p[1]]));
  for (const r of buildingRings) if (r.length >= 2) rings.push(r.map((p): Position => [p[0], p[1]]));
  return rings;
}

/**
 * 끄는 거리(dLng, dLat)를 마그넷으로 고친다: 옮긴 자리에서 tolM 안에 이웃 부스 변·기준선·건물 벽이 있으면 딱 붙인다.
 * 붙을 곳이 없으면 그대로 돌려준다.
 */
export function snapMove(
  overlay: FestivalOverlay,
  ids: readonly string[],
  dLng: number,
  dLat: number,
  targets: readonly (readonly Position[])[],
  tolM: number = BOOTH_SNAP_M,
): [number, number] {
  const set = new Set(ids);
  const moved = overlay.booths.filter((b) => set.has(b.id)).map((b) => closeBoothRing(b.polygon).map((p): Position => [p[0] + dLng, p[1] + dLat]));
  if (moved.length === 0) return [dLng, dLat];
  const off = snapOffset(moved, { rings: targets.map((r) => [...r]) }, tolM);
  return off ? [dLng + off[0], dLat + off[1]] : [dLng, dLat];
}

/** 돌리는 각도를 마그넷으로: 이웃 부스·건물 벽 방향과 4° 안이면 그 방향에 맞춘다. 맞출 것이 없으면 null. */
export function snapRotation(overlay: FestivalOverlay, ids: readonly string[], buildingRings: readonly (readonly Position[])[] = []): number | null {
  const first = overlay.booths.find((b) => ids.includes(b.id));
  const r = first ? boothRect(first.polygon) : null;
  if (!r) return null;
  const refs: number[] = [];
  for (const b of overlay.booths) {
    if (ids.includes(b.id)) continue;
    const o = boothRect(b.polygon);
    if (o) refs.push(o.angleDeg);
  }
  for (const ring of buildingRings) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i]!, c = ring[i + 1]!;
      const kx = Math.cos((a[1] * Math.PI) / 180);
      const dx = (c[0] - a[0]) * kx, dy = c[1] - a[1];
      if (Math.hypot(dx, dy) > 1e-7) refs.push((Math.atan2(dy, dx) * 180) / Math.PI);
    }
  }
  return snapAngleDelta(r.angleDeg, refs);
}

// ---- 축제 장소(메인 무대 등) ----

export interface PlacePatch { label?: string; aliases?: string[]; kind?: FestivalPlace['kind']; node_id?: string | null; position?: Position | null; note?: string | null }

export function addPlace(overlay: FestivalOverlay, label: string, position: Position | null, kind: FestivalPlace['kind'] = 'stage'): FestivalEdit {
  const name = label.trim();
  if (!name) return fail('장소 이름을 넣어 주세요(예: 메인 무대(노천극장)).');
  const places = overlay.places ?? [];
  const base = kind === 'stage' ? 'stage' : 'place';
  let n = 1;
  while (places.some((p) => p.id === `${base}-${n}`)) n++;
  const place: FestivalPlace = { id: `${base}-${n}`, label: name, aliases: [], kind, node_id: null, position: position ? round(position) : null, note: null };
  return done({ ...overlay, places: [...places, place] });
}

export function setPlace(overlay: FestivalOverlay, placeId: string, patch: PlacePatch): FestivalEdit {
  const places = overlay.places ?? [];
  const place = places.find((p) => p.id === placeId);
  if (!place) return fail(`장소 "${placeId}"를 찾을 수 없습니다.`);
  if (patch.label !== undefined && !patch.label.trim()) return fail('장소 이름은 비울 수 없습니다.');
  const next: FestivalPlace = {
    ...place,
    ...(patch.label !== undefined ? { label: patch.label.trim() } : {}),
    ...(patch.aliases !== undefined ? { aliases: [...new Set(patch.aliases.map((a) => a.trim()).filter(Boolean))] } : {}),
    ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
    ...(patch.node_id !== undefined ? { node_id: patch.node_id?.trim() || null } : {}),
    ...(patch.position !== undefined ? { position: patch.position ? round(patch.position) : null } : {}),
    ...(patch.note !== undefined ? { note: patch.note?.trim() || null } : {}),
  };
  return done({ ...overlay, places: places.map((p) => (p.id === placeId ? next : p)) });
}

export function removePlace(overlay: FestivalOverlay, placeId: string): FestivalEdit {
  const places = overlay.places ?? [];
  if (!places.some((p) => p.id === placeId)) return fail(`장소 "${placeId}"를 찾을 수 없습니다.`);
  return done({ ...overlay, places: places.filter((p) => p.id !== placeId) });
}

// ---- 장소 이름으로 자리 찾기 ----

export interface LocationCandidate {
  /** 건물 이름이나 축제 장소 이름. */
  name: string;
  /** 다른 이름(별칭). */
  aliases?: string[];
  /** 건물이면 외곽선(가운데·"앞" 계산과 벽 맞추기에 쓴다). */
  ring?: Position[] | null;
  position?: Position | null;
}

export interface LocationSpot {
  name: string;
  position: Position;
  /** 건물 앞이면 그 건물 외곽선(벽 맞추기용). */
  ring: Position[] | null;
  /** "앞"으로 찾았는가. */
  front: boolean;
}

const SIDE_WORDS = ['앞', '옆', '뒤', '근처', '광장'] as const;

/**
 * "한마당", "학생회관 앞", "신소재공학관 앞" 같은 이름으로 자리를 찾는다. 이름 끝의 "앞·옆·뒤·근처"는 떼고 찾고,
 * 건물이면 외곽선 가운데, "앞"이면 외곽선에서 캠퍼스 중심(또는 `toward`) 쪽으로 가장 가까운 변의 바깥 6 m 자리를 쓴다.
 */
export function findLocationSpot(query: string, candidates: readonly LocationCandidate[], toward?: Position | null): LocationSpot | null {
  const raw = query.trim();
  if (!raw) return null;
  let base = raw;
  let side: string | null = null;
  for (const w of SIDE_WORDS) {
    if (w === '광장') continue;
    if (base.endsWith(` ${w}`) || (base.endsWith(w) && base.length > w.length + 1)) { side = w; base = base.slice(0, -w.length).trim(); break; }
  }
  const key = festivalNameKey(base);
  const keys = (c: LocationCandidate) => [c.name, ...(c.aliases ?? [])].map(festivalNameKey);
  const hit = candidates.find((c) => keys(c).includes(key))
    ?? candidates.find((c) => keys(c).includes(festivalNameKey(raw)))
    ?? candidates.find((c) => key.length >= 2 && keys(c).some((k) => k.includes(key) || key.includes(k)));
  if (!hit) return null;
  const ring = hit.ring && hit.ring.length >= 3 ? closeBoothRing(hit.ring) : null;
  const center = ring ? polygonCenter(ring) : hit.position ?? null;
  if (!center) return null;
  if (ring && side === '앞') {
    const target = toward ?? null;
    const front = frontOf(ring, center, target);
    return { name: raw, position: front, ring, front: true };
  }
  return { name: raw, position: center, ring, front: false };
}

/** 외곽선 변 가운데 중 `toward`(없으면 남쪽) 방향으로 가장 바깥인 변의 바깥 6 m 자리. */
function frontOf(ring: Position[], center: Position, toward: Position | null): Position {
  const kx = 111320 * Math.cos((center[1] * Math.PI) / 180), ky = 110574;
  const dir = toward ? [(toward[0] - center[0]) * kx, (toward[1] - center[1]) * ky] : [0, -1];
  const len = Math.hypot(dir[0]!, dir[1]!) || 1;
  const [ux, uy] = [dir[0]! / len, dir[1]! / len];
  let best: { score: number; mid: Position } | null = null;
  for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i]!, b = ring[i + 1]!;
    const mid: Position = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const score = (mid[0] - center[0]) * kx * ux + (mid[1] - center[1]) * ky * uy;
    if (!best || score > best.score) best = { score, mid };
  }
  const mid = best!.mid;
  const out = [(mid[0] - center[0]) * kx, (mid[1] - center[1]) * ky];
  const ol = Math.hypot(out[0]!, out[1]!) || 1;
  return round([mid[0] + ((out[0]! / ol) * 6) / kx, mid[1] + ((out[1]! / ol) * 6) / ky]);
}

/** 건물 외곽선에서 가장 가까운 벽 방향(지도 동쪽 기준, 시계 반대 +). 사진 블록 배치를 벽에 맞출 때 쓴다. */
export function nearestWallAngle(ring: readonly Position[], at: Position): number | null {
  let best: { d: number; angle: number } | null = null;
  const kx = 111320 * Math.cos((at[1] * Math.PI) / 180), ky = 110574;
  for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i]!, b = ring[i + 1]!;
    const ax = (a[0] - at[0]) * kx, ay = (a[1] - at[1]) * ky, bx = (b[0] - at[0]) * kx, by = (b[1] - at[1]) * ky;
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (!best || d < best.d) best = { d, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
  }
  return best ? best.angle : null;
}

/** 사진에서 만든 블록 폴리곤을 새 부스(확인 필요)로 더한다. 고른 것으로 돌려줄 id들도 준다. */
export function addBoothPolygons(overlay: FestivalOverlay, polygons: readonly Position[][], zone: string | null = null): { edit: FestivalEdit; ids: string[] } {
  if (polygons.length === 0) return { edit: fail('사진에서 부스 블록을 찾지 못했습니다. 블록 색을 다시 골라 주세요.'), ids: [] };
  const taken = new Set(overlay.booths.map((b) => b.id));
  const ids: string[] = [];
  const added: FestivalBooth[] = [];
  let n = 1;
  for (const [i, polygon] of polygons.entries()) {
    while (taken.has(`booth-${String(n).padStart(3, '0')}`)) n++;
    const id = `booth-${String(n).padStart(3, '0')}`;
    taken.add(id);
    ids.push(id);
    added.push({
      id, name: null, category: 'other', zone, gate_id: null, number: null,
      color: BOOTH_COLORS[(overlay.booths.length + i) % BOOTH_COLORS.length]!.toUpperCase(),
      polygon: closeBoothRing(polygon.map(round)), review: true,
    });
  }
  return { edit: done({ ...overlay, booths: [...overlay.booths, ...added] }), ids };
}

/** 고른 부스들의 공통 크기·각도(패널에 보여 준다). 서로 다르면 첫 부스 값. */
export function groupRect(overlay: FestivalOverlay, ids: readonly string[]): { widthM: number; depthM: number; angleDeg: number } | null {
  const first = overlay.booths.find((b) => ids.includes(b.id));
  const r = first ? boothRect(first.polygon) : null;
  return r ? { widthM: r.widthM, depthM: r.depthM, angleDeg: r.angleDeg } : null;
}
