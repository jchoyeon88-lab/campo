// 현장 사진 매핑 zip(survey.json + photos/*)을 관리자 웹에서 바로 올리기 위한 순수 로직. React·Supabase·DOM 없음,
// 그래서 test/surveyPhotos.test.ts가 Node에서 돌린다.
//
// 규칙은 supabase/photo-pipeline/src/plan.ts(PC 터미널 스크립트)와 같다. 바꾸면 두 곳에서 같은 사진에 다른 id가 생겨
// 중복 행이 된다: PHOTO_PATH, photoIdOf, headingOf, buildNodeIndex, planSurvey, storagePaths.
// 파이프라인은 node:crypto(sha1)를 쓰지만 브라우저에는 없어서, 같은 결과를 내는 작은 sha1을 여기 둔다.
// 이미지 크기·품질·2 MB 제한은 packages/editor/src/photos/photoModel.ts와 같다.

import { CAMPUS_ID } from './campusFiles.ts';

export const PHOTO_BUCKET = 'campus-photos';
export const PHOTO_TABLE = 'campus_photos';
export const ID_MAX = 80;
export const HEADING_SOURCES = ['sensor', 'dial', 'manual'] as const;
export type HeadingSource = (typeof HEADING_SOURCES)[number];

/** 버킷 설정(0002): WebP만, 한 장 2 MB까지. */
export const MAX_BYTES = 2 * 1024 * 1024;
export const WEBP = 'image/webp';
/** 파이프라인 FULL = { size: 1280, quality: 80 }, THUMB = { size: 128, quality: 75 }와 같다(품질은 0~1). */
export const FULL = { size: 1280, quality: 0.8 } as const;
export const THUMB = { size: 128, quality: 0.75 } as const;
/** 2 MB를 넘으면 이 품질로 차례로 다시 만든다. */
export const RETRY_QUALITIES = [0.7, 0.6, 0.5] as const;

/** Photo paths the survey schema allows (data/schema/survey.schema.json, attachment.photos). Same as the pipeline. */
export const PHOTO_PATH = /^photos\/[A-Za-z0-9][A-Za-z0-9_-]*\.(jpg|jpeg|png|heic)$/i;

// ---------------------------------------------------------------------------
// sha1 (synchronous, so photoIdOf keeps the pipeline's signature)
// ---------------------------------------------------------------------------

/** Lowercase hex SHA-1 of the UTF-8 bytes of `s`. Same output as node:crypto createHash('sha1'). */
export function sha1Hex(s: string): string {
  const msg = new TextEncoder().encode(s);
  const bitLen = msg.length * 8;
  const total = (((msg.length + 9 + 63) >> 6) << 6);
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(total - 4, bitLen >>> 0);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  const rotl = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3]! ^ w[i - 8]! ^ w[i - 14]! ^ w[i - 16]!, 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999]
        : i < 40 ? [b ^ c ^ d, 0x6ed9eba1]
          : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc]
            : [b ^ c ^ d, 0xca62c1d6];
      const t = (rotl(a, 5) + f + e + k + w[i]!) >>> 0;
      e = d; d = c; c = rotl(b, 30) >>> 0; b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, '0')).join('');
}

/** 바이트 → 소문자 16진수. */
export function hex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(view, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 원본 파일 내용의 sha256(파이프라인과 같이 '원본 파일'의 지문). Web Crypto: 브라우저와 Node 모두. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return hex(await crypto.subtle.digest('SHA-256', copy.buffer));
}

// ---------------------------------------------------------------------------
// The pipeline's rules (supabase/photo-pipeline/src/plan.ts), unchanged
// ---------------------------------------------------------------------------

/** Building and floor of a map node, read from the campus map GeoJSON. */
export interface NodeInfo {
  building_id: string | null;
  level: number | null;
}

/** One photo to upload. Field names follow the campus_photos table. */
export interface PlannedPhoto {
  surveyId: string;
  /** Path inside the survey folder, e.g. photos/n_x-1.jpg */
  photoPath: string;
  id: string;
  campus_id: string;
  node_id: string;
  building_id: string | null;
  level: number | null;
  heading_deg: number | null;
  heading_source: HeadingSource | null;
  hfov_deg: number | null;
  direction_hint: string | null;
}

export interface SurveyPlan {
  photos: PlannedPhoto[];
  warnings: string[];
}

/** Stable photo id: same as the pipeline (node id + "-" + file stem, [a-z0-9_-], ≤ 80, hash when lossy). */
export function photoIdOf(nodeId: string, photoPath: string): string {
  const file = photoPath.split('/').pop() ?? photoPath;
  const stem = file.replace(/\.[^.]+$/, '');
  const raw = `${nodeId}-${stem}`;
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
  const lossless = slug === raw.toLowerCase() && slug.length <= ID_MAX;
  if (lossless && slug.length > 0) return slug;
  const hash = sha1Hex(`${nodeId}|${photoPath}`).slice(0, 8);
  const head = slug.slice(0, ID_MAX - hash.length - 1).replace(/-+$/g, '');
  return head.length > 0 ? `${head}-${hash}` : hash;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

/** heading in [0, 360), else null. */
export function headingOf(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 360 ? v : null;
}

/** Reads node id -> building/level from GeoJSON FeatureCollections. Only Point features with kind "node". */
export function buildNodeIndex(collections: readonly unknown[]): Map<string, NodeInfo> {
  const index = new Map<string, NodeInfo>();
  for (const fc of collections) {
    if (!isObject(fc) || !Array.isArray(fc['features'])) continue;
    for (const f of fc['features'] as unknown[]) {
      if (!isObject(f) || typeof f['id'] !== 'string') continue;
      const props = isObject(f['properties']) ? f['properties'] : {};
      if (props['kind'] !== undefined && props['kind'] !== 'node') continue;
      const building = text(props['building_id']);
      const level = typeof props['level'] === 'number' && Number.isInteger(props['level']) && props['level'] !== 0 ? props['level'] : null;
      index.set(f['id'], { building_id: building, level });
    }
  }
  return index;
}

/** node index from the server's campus_map_files rows (only *.geojson are read; a broken file is ignored). */
export function nodeIndexFromMapFiles(files: readonly { path: string; text: string }[]): Map<string, NodeInfo> {
  const collections: unknown[] = [];
  for (const f of files) {
    if (!f.path.endsWith('.geojson')) continue;
    try {
      collections.push(JSON.parse(f.text));
    } catch {
      // 깨진 파일은 데이터 담당이 고친다. 여기서는 건물·층을 비울 뿐이다.
    }
  }
  return buildNodeIndex(collections);
}

/** Turns one survey.json into planned photos. `exists` tells whether a photo path is in the survey folder. */
export function planSurvey(
  survey: unknown,
  surveyId: string,
  nodes: ReadonlyMap<string, NodeInfo>,
  exists: (photoPath: string) => boolean,
  campusId: string = CAMPUS_ID,
): SurveyPlan {
  const photos: PlannedPhoto[] = [];
  const warnings: string[] = [];
  if (!isObject(survey)) return { photos, warnings: [`${surveyId}: survey.json을 읽을 수 없습니다.`] };
  const attachments = survey['attachments'];
  if (!isObject(attachments)) return { photos, warnings };

  for (const [nodeId, att] of Object.entries(attachments)) {
    if (!isObject(att) || !Array.isArray(att['photos'])) continue;
    const meta = isObject(att['photo_meta']) ? att['photo_meta'] : {};
    for (const p of att['photos'] as unknown[]) {
      if (typeof p !== 'string' || !PHOTO_PATH.test(p)) {
        warnings.push(`${surveyId}: 지점 ${nodeId}의 사진 경로 "${String(p)}"가 형식에 맞지 않아 건너뜁니다.`);
        continue;
      }
      if (!exists(p)) {
        warnings.push(`${surveyId}: ${p} 파일이 zip 안에 없어 건너뜁니다.`);
        continue;
      }
      const m = isObject(meta[p]) ? (meta[p] as Record<string, unknown>) : {};
      const source = m['heading_source'];
      const hfov = m['hfov_deg'];
      const node = nodes.get(nodeId);
      photos.push({
        surveyId,
        photoPath: p,
        id: photoIdOf(nodeId, p),
        campus_id: campusId,
        node_id: nodeId,
        building_id: node?.building_id ?? null,
        level: node?.level ?? null,
        heading_deg: headingOf(m['heading_deg']),
        heading_source: typeof source === 'string' && (HEADING_SOURCES as readonly string[]).includes(source) ? (source as HeadingSource) : null,
        hfov_deg: typeof hfov === 'number' && Number.isFinite(hfov) && hfov > 0 && hfov < 180 ? hfov : null,
        direction_hint: text(m['direction_hint']),
      });
    }
  }
  return { photos, warnings };
}

/** Storage paths for a new photo. The file name equals the table id (pipeline rule). */
export const storagePaths = (id: string) => ({ thumb: `thumbs/${id}.webp`, full: `full/${id}.webp` });

/**
 * Paths for a photo that replaces one already on the server: the fingerprint's first 8 characters are added
 * (same as the editor's newObjectPaths). Public URLs are cached for a year, so the same name would keep showing the old photo.
 */
export const replacePaths = (id: string, sha256: string) => {
  const tag = sha256.slice(0, 8);
  return { thumb: `thumbs/${id}-${tag}.webp`, full: `full/${id}-${tag}.webp` };
};

// ---------------------------------------------------------------------------
// Reading the zip
// ---------------------------------------------------------------------------

/** One survey found in the zip. `photos` holds the files under its photos/ folder, by "photos/<name>". */
export interface ZipSurvey {
  id: string;
  /** Folder inside the zip ("" for the root, else "<folder>/"). */
  prefix: string;
  json: unknown;
  photos: Map<string, Uint8Array>;
}

const SURVEY_FILE = 'survey.json';
const IGNORED = /(^|\/)(__MACOSX\/|\._|\.DS_Store$)/;

/** Which zip entries are worth unpacking (fflate's unzipSync filter): survey.json and photos, at the root or one folder down. */
export function wantedZipEntry(name: string): boolean {
  if (name.endsWith('/') || IGNORED.test(name) || name.includes('..')) return false;
  return /^([^/]+\/)?survey\.json$/.test(name) || /^([^/]+\/)?photos\/[^/]+$/.test(name);
}

/**
 * Surveys in an unpacked zip: survey.json at the root (one survey), else every `<folder>/survey.json` one level down.
 * A root survey takes its id from survey.json's "id", else from the zip's file name; a folder survey from the folder name
 * (the pipeline uses the folder name under data/surveys/).
 */
export function readSurveyZip(entries: Readonly<Record<string, Uint8Array>>, zipName: string): { surveys: ZipSurvey[] } | { error: string } {
  const names = Object.keys(entries).filter(wantedZipEntry);
  const decoder = new TextDecoder();
  const parse = (name: string): unknown => {
    try {
      return JSON.parse(decoder.decode(entries[name]).replace(/^﻿/, ''));
    } catch {
      return null;
    }
  };
  const collect = (prefix: string): Map<string, Uint8Array> => {
    const photos = new Map<string, Uint8Array>();
    for (const n of names) {
      if (!n.startsWith(`${prefix}photos/`)) continue;
      const rest = n.slice(prefix.length);
      if (rest.split('/').length === 2) photos.set(rest, entries[n]!);
    }
    return photos;
  };

  if (names.includes(SURVEY_FILE)) {
    const json = parse(SURVEY_FILE);
    const fromJson = isObject(json) ? text(json['id']) : null;
    const fromName = zipName.replace(/\.zip$/i, '').trim();
    return { surveys: [{ id: fromJson ?? (fromName || 'survey'), prefix: '', json, photos: collect('') }] };
  }
  const folders = names
    .filter((n) => /^[^/]+\/survey\.json$/.test(n))
    .map((n) => n.slice(0, -SURVEY_FILE.length))
    .sort();
  if (folders.length === 0) {
    return { error: 'zip 안에 survey.json이 없습니다. 현장 조사 앱에서 내보낸 zip(survey.json + photos/)인지 확인해 주세요.' };
  }
  return {
    surveys: folders.map((prefix) => ({ id: prefix.slice(0, -1), prefix, json: parse(`${prefix}${SURVEY_FILE}`), photos: collect(prefix) })),
  };
}

// ---------------------------------------------------------------------------
// Image kind (HEIC is decided by its bytes, like the pipeline's images.ts)
// ---------------------------------------------------------------------------

export type ImageKind = 'heic' | 'avif' | 'jpeg' | 'png' | 'webp' | 'unknown';
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1', 'heif']);
const AVIF_BRANDS = new Set(['avif', 'avis']);
const latin1 = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** What the first bytes say the file is. Same rules as supabase/photo-pipeline/src/images.ts sniffImage. */
export function sniffImage(b: Uint8Array): ImageKind {
  if (b.length < 4) return 'unknown';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 8 && png.every((x, i) => b[i] === x)) return 'png';
  if (b.length >= 12 && latin1(b, 0, 4) === 'RIFF' && latin1(b, 8, 12) === 'WEBP') return 'webp';
  if (b.length >= 12 && latin1(b, 4, 8) === 'ftyp') {
    const declared = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0);
    const end = declared >= 16 && declared <= b.length ? declared : b.length;
    const brands = [latin1(b, 8, 12)];
    for (let at = 16; at + 4 <= end; at += 4) brands.push(latin1(b, at, at + 4));
    if (brands.some((x) => AVIF_BRANDS.has(x))) return 'avif';
    if (brands.some((x) => HEIC_BRANDS.has(x))) return 'heic';
  }
  return 'unknown';
}

/** The header decides when it recognises the file; the extension only when the header says nothing. */
export function isHeicInput(bytes: Uint8Array, path: string): boolean {
  const kind = sniffImage(bytes);
  if (kind !== 'unknown') return kind === 'heic';
  return /\.(heic|heif)$/i.test(path);
}

export const HEIC_HINT =
  'HEIC 사진은 이 브라우저에서 열지 못해 건너뛰었습니다. 사파리(Mac)에서 다시 올리거나, 휴대폰 카메라 포맷을 \'높은 호환성\'(JPG)으로 바꾸거나 JPG로 변환해 넣어 주세요. PC 터미널 스크립트(supabase/photo-pipeline)는 HEIC도 변환합니다.';

// ---------------------------------------------------------------------------
// Image size (pure parts of the browser WebP conversion)
// ---------------------------------------------------------------------------

/** 긴 변이 `max`를 넘지 않게 줄인 크기(키우지 않는다, 최소 1px). */
export function fitInside(width: number, height: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** 기본 품질, 그다음 2 MB를 넘을 때 쓸 더 낮은 품질. */
export const qualitySteps = (base: number): number[] => [base, ...RETRY_QUALITIES.filter((q) => q < base)];

// ---------------------------------------------------------------------------
// What to do with each photo, against the rows already on the server
// ---------------------------------------------------------------------------

/** What the table already holds for one photo. */
export interface ExistingRow {
  id: string;
  node_id: string;
  heading_deg: number | null;
  sha256: string | null;
  thumb_url: string;
  full_url: string;
}
export const EXISTING_COLUMNS = 'id,node_id,heading_deg,sha256,thumb_url,full_url';

/** 같은 id가 서버에 이미 있고 내용이 다를 때: 그대로 두기(기본) 또는 zip 사진으로 덮어쓰기. */
export type ExistingMode = 'keep' | 'overwrite';

export type Decision =
  | { action: 'upload'; reason: 'new' }
  | { action: 'replace'; existing: ExistingRow }
  | { action: 'skip'; reason: 'same' | 'kept' | 'duplicate-in-zip' }
  | { action: 'skip'; reason: 'duplicate-elsewhere'; otherId: string };

export interface PhotoWithSha extends PlannedPhoto {
  sha256: string;
  heic: boolean;
}

export interface PlanItem {
  photo: PhotoWithSha;
  decision: Decision;
}

/**
 * Decides every photo in order, as if the earlier ones were already uploaded (the pipeline updates its maps the same way),
 * so two copies of one photo in the zip never become two rows (campus_photos_sha256_key is unique).
 * - same id and same content: skip
 * - same content already under another id: skip (warn when it is a different node or heading)
 * - same id, different content: keep the server's row, or overwrite it when `mode` is 'overwrite'
 * - otherwise: new
 */
export function decideAll(photos: readonly PhotoWithSha[], existing: readonly ExistingRow[], mode: ExistingMode): PlanItem[] {
  const byId = new Map(existing.map((r) => [r.id, r]));
  const bySha = new Map(existing.filter((r) => r.sha256).map((r) => [r.sha256!, r]));
  const seenIds = new Set<string>();
  const out: PlanItem[] = [];
  for (const photo of photos) {
    let decision: Decision;
    const sameId = byId.get(photo.id);
    const sameSha = bySha.get(photo.sha256);
    if (seenIds.has(photo.id)) decision = { action: 'skip', reason: 'duplicate-in-zip' };
    else if (sameId && sameId.sha256 === photo.sha256) decision = { action: 'skip', reason: 'same' };
    else if (sameSha && sameSha.id !== photo.id) {
      decision = sameSha.node_id === photo.node_id && sameSha.heading_deg === photo.heading_deg
        ? { action: 'skip', reason: 'same' }
        : { action: 'skip', reason: 'duplicate-elsewhere', otherId: sameSha.id };
    } else if (sameId) decision = mode === 'overwrite' ? { action: 'replace', existing: sameId } : { action: 'skip', reason: 'kept' };
    else decision = { action: 'upload', reason: 'new' };
    seenIds.add(photo.id);
    if (decision.action !== 'skip') {
      const row: ExistingRow = { id: photo.id, node_id: photo.node_id, heading_deg: photo.heading_deg, sha256: photo.sha256, thumb_url: '', full_url: '' };
      byId.set(photo.id, row);
      bySha.set(photo.sha256, row);
    }
    out.push({ photo, decision });
  }
  return out;
}

export interface PlanCounts {
  upload: number;
  replace: number;
  same: number;
  kept: number;
  duplicate: number;
}

export function countDecisions(items: readonly PlanItem[]): PlanCounts {
  const c: PlanCounts = { upload: 0, replace: 0, same: 0, kept: 0, duplicate: 0 };
  for (const { decision: d } of items) {
    if (d.action === 'upload') c.upload++;
    else if (d.action === 'replace') c.replace++;
    else if (d.reason === 'same') c.same++;
    else if (d.reason === 'kept') c.kept++;
    else c.duplicate++;
  }
  return c;
}

/** Korean one-liners for skipped photos a person should look at. */
export function decisionWarnings(items: readonly PlanItem[]): string[] {
  const out: string[] = [];
  for (const { photo, decision: d } of items) {
    if (d.action !== 'skip') continue;
    if (d.reason === 'duplicate-elsewhere') out.push(`${photo.photoPath}: 같은 사진이 다른 지점/방향으로 이미 있어 건너뜁니다(${photo.id} = ${d.otherId}). 어느 쪽이 맞는지 확인해 주세요.`);
    if (d.reason === 'duplicate-in-zip') out.push(`${photo.photoPath}: 같은 id(${photo.id})의 사진이 zip 안에 또 있어 건너뜁니다(확장자만 다른 파일).`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The preview: everything shown before anything is sent
// ---------------------------------------------------------------------------

export interface Preview {
  surveys: string[];
  /** Photo paths the survey(s) list. */
  listed: number;
  /** Photos that can be uploaded (valid path, file present in the zip). */
  photos: PhotoWithSha[];
  /** Distinct node ids among `photos`, and how many of them the server map knows. */
  nodes: number;
  matchedNodes: number;
  unmatchedNodes: string[];
  heic: number;
  /** Files under photos/ that no survey lists (not uploaded). */
  unlisted: string[];
  warnings: string[];
}

/** Counts photo paths listed in a survey.json (whatever their format), for the "total" line. */
function listedCount(json: unknown): number {
  if (!isObject(json) || !isObject(json['attachments'])) return 0;
  let n = 0;
  for (const att of Object.values(json['attachments'])) if (isObject(att) && Array.isArray(att['photos'])) n += att['photos'].length;
  return n;
}

/**
 * Plans every survey of the zip. `shaOf` gives the sha256 of a file's bytes (async Web Crypto in the browser).
 * Returns the photos in survey order with their fingerprints; decideAll then compares them with the server.
 */
export async function buildPreview(
  surveys: readonly ZipSurvey[],
  nodes: ReadonlyMap<string, NodeInfo>,
  campusId: string,
  shaOf: (bytes: Uint8Array) => Promise<string>,
): Promise<Preview> {
  const photos: PhotoWithSha[] = [];
  const warnings: string[] = [];
  const unlisted: string[] = [];
  let listed = 0;
  for (const s of surveys) {
    listed += listedCount(s.json);
    const plan = planSurvey(s.json, s.id, nodes, (p) => s.photos.has(p), campusId);
    warnings.push(...plan.warnings);
    const used = new Set(plan.photos.map((p) => p.photoPath));
    for (const name of s.photos.keys()) if (!used.has(name)) unlisted.push(`${s.prefix}${name}`);
    for (const p of plan.photos) {
      const bytes = s.photos.get(p.photoPath)!;
      photos.push({ ...p, sha256: await shaOf(bytes), heic: isHeicInput(bytes, p.photoPath) });
    }
  }
  const nodeIds = [...new Set(photos.map((p) => p.node_id))];
  const unmatchedNodes = nodeIds.filter((id) => !nodes.has(id)).sort();
  const heic = photos.filter((p) => p.heic).length;
  if (unmatchedNodes.length > 0) {
    warnings.push(`서버 지도에 없는 지점 ${unmatchedNodes.length}곳의 사진은 건물·층을 비워 둔 채 올립니다. 지점 id가 맞는지, 지도를 먼저 서버에 올렸는지 확인해 주세요.`);
  }
  if (heic > 0) warnings.push(`HEIC 사진 ${heic}장: 크롬·엣지 등은 HEIC를 열지 못할 수 있습니다. 열지 못한 사진은 건너뛰고 끝에 알려 드립니다.`);
  return {
    surveys: surveys.map((s) => s.id),
    listed,
    photos,
    nodes: nodeIds.length,
    matchedNodes: nodeIds.length - unmatchedNodes.length,
    unmatchedNodes,
    heic,
    unlisted: unlisted.sort(),
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Upload steps for one photo
// ---------------------------------------------------------------------------

/** The campus_photos row written for one photo (all columns the pipeline writes). */
export interface PhotoRowWrite extends Omit<PlannedPhoto, 'surveyId' | 'photoPath'> {
  thumb_url: string;
  full_url: string;
  sha256: string;
}

export interface UploadSteps {
  /** Upload these two files first (upsert: a retry after a half-finished run must not fail). */
  uploads: { path: string; variant: 'full' | 'thumb' }[];
  /** Then write the row (upsert on id). */
  row: PhotoRowWrite;
  /** Then remove the old files of a replaced row (never before the row points at the new ones). */
  removeAfter: string[];
}

/** 공개 URL → 버킷 안 경로. 이 버킷의 URL이 아니면 null. */
export function objectPathOf(url: string, bucket = PHOTO_BUCKET): string | null {
  const marker = `/storage/v1/object/public/${bucket}/`;
  const at = url.indexOf(marker);
  if (at < 0) return null;
  const path = url.slice(at + marker.length).split(/[?#]/)[0]!;
  try { return decodeURIComponent(path) || null; } catch { return null; }
}

/**
 * Order that never leaves a row pointing at a missing file: upload the two WebP files, write the row, then (on a
 * replace) remove the old files. A new photo uses the pipeline's names (thumbs/<id>.webp); a replacement adds the
 * fingerprint so the year-long cache of the old URL does not show the old photo.
 */
export function uploadSteps(item: PlanItem, publicUrl: (path: string) => string): UploadSteps | null {
  const d = item.decision;
  if (d.action === 'skip') return null;
  const { surveyId: _s, photoPath: _p, sha256, heic: _h, ...cols } = item.photo;
  const paths = d.action === 'replace' ? replacePaths(cols.id, sha256) : storagePaths(cols.id);
  const old = d.action === 'replace'
    ? [objectPathOf(d.existing.full_url), objectPathOf(d.existing.thumb_url)].filter((p): p is string => p !== null && p !== paths.full && p !== paths.thumb)
    : [];
  return {
    uploads: [{ path: paths.full, variant: 'full' }, { path: paths.thumb, variant: 'thumb' }],
    row: { ...cols, thumb_url: publicUrl(paths.thumb), full_url: publicUrl(paths.full), sha256 },
    removeAfter: old,
  };
}

/** Supabase·브라우저 오류 → 한국어 안내. */
export function uploadErrorMessage(e: { code?: string; message?: string; statusCode?: string | number } | null | undefined): string {
  const msg = e?.message ?? '';
  const status = String(e?.statusCode ?? '');
  if (e?.code === '42501' || status === '403' || /permission denied|row-level security|violates row-level|Unauthorized/i.test(msg)) {
    return '관리자 계정만 사진을 올릴 수 있습니다. 관리자 계정으로 로그인했는지 확인해 주세요.';
  }
  if (e?.code === '23505' || /duplicate key|campus_photos_sha256_key/i.test(msg)) return '같은 사진이 이미 다른 id로 올라가 있습니다.';
  if (status === '413' || /exceeded the maximum allowed size|Payload too large/i.test(msg)) return '변환한 사진이 2 MB를 넘습니다.';
  if (/mime type|invalid_mime_type/i.test(msg)) return '서버는 WebP 사진만 받습니다.';
  if (/Bucket not found/i.test(msg)) return 'campus-photos 버킷이 없습니다. Supabase에 0002_campus_photos.sql을 실행했는지 확인해 주세요.';
  if (/JWT|token is expired|invalid claim/i.test(msg)) return '로그인이 만료됐습니다. 다시 로그인해 주세요.';
  if (/Failed to fetch|NetworkError|fetch failed|Load failed/i.test(msg)) return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
  return msg || '알 수 없는 오류가 났습니다.';
}
