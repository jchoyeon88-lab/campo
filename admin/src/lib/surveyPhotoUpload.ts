// 브라우저 쪽 손발: zip 읽기, 서버 지도·사진 행 읽기, WebP 변환, 사진 한 장 올리기.
// 무엇을 올릴지는 surveyPhotos.ts(순수 로직)가 정한다. 공개 키 + 관리자 로그인 세션만 쓰고, 쓰기 권한은 0007의 is_admin() 정책이 준다.
import type { SupabaseClient } from '@supabase/supabase-js';
import { unzipSync } from 'fflate';
import {
  EXISTING_COLUMNS,
  FULL,
  MAX_BYTES,
  PHOTO_BUCKET,
  PHOTO_TABLE,
  THUMB,
  WEBP,
  fitInside,
  nodeIndexFromMapFiles,
  qualitySteps,
  readSurveyZip,
  uploadErrorMessage,
  uploadSteps,
  wantedZipEntry,
  type ExistingRow,
  type NodeInfo,
  type PlanItem,
  type ZipSurvey,
} from './surveyPhotos.ts';

export type PhotoClient = Pick<SupabaseClient, 'from' | 'storage'>;

export class UploadError extends Error {}
const fail = (e: { code?: string; message?: string; statusCode?: string | number } | null | undefined): never => {
  throw new UploadError(uploadErrorMessage(e));
};

const PAGE = 1000;

/** Unpacks only survey.json and photos/* (root or one folder down). */
export async function openSurveyZip(file: File): Promise<{ surveys: ZipSurvey[] } | { error: string }> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => wantedZipEntry(f.name) });
  } catch (e) {
    return { error: `zip 파일을 열 수 없습니다. ${(e as Error).message}` };
  }
  return readSurveyZip(entries, file.name);
}

/** node id -> building/level from the campus map already on the server (campus_map_files *.geojson). */
export async function loadServerNodeIndex(c: PhotoClient, campusId: string): Promise<Map<string, NodeInfo>> {
  const files: { path: string; text: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await c.from('campus_map_files').select('path,text').eq('campus_id', campusId).like('path', '%.geojson').order('path').range(from, from + PAGE - 1);
    if (error) fail(error);
    const page = (data ?? []) as { path: string; text: string }[];
    files.push(...page);
    if (page.length < PAGE) return nodeIndexFromMapFiles(files);
  }
}

/** Every campus_photos row of this campus (only the columns the decision needs). */
export async function loadExistingRows(c: PhotoClient, campusId: string): Promise<ExistingRow[]> {
  const rows: ExistingRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await c.from(PHOTO_TABLE).select(EXISTING_COLUMNS).eq('campus_id', campusId).order('id').range(from, from + PAGE - 1);
    if (error) fail(error);
    const page = (data ?? []) as unknown as ExistingRow[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

// ---------------------------------------------------------------------------
// WebP (same sizes and qualities as packages/editor/src/photos/webp.ts and the pipeline)
// ---------------------------------------------------------------------------

/** The photo could not be decoded by this browser (typically HEIC in Chrome/Edge/Firefox). */
export class DecodeError extends Error {}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new UploadError('사진을 WebP로 바꾸지 못했습니다.'))), WEBP, quality));
}

export async function variant(bitmap: ImageBitmap, spec: { size: number; quality: number }): Promise<Blob> {
  const { width, height } = fitInside(bitmap.width, bitmap.height, spec.size);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new UploadError('이 브라우저에서 사진을 그리지 못했습니다.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  for (const quality of qualitySteps(spec.quality)) {
    const blob = await encode(canvas, quality);
    // WebP를 못 만드는 브라우저는 PNG를 돌려준다: 버킷이 받지 않으므로 여기서 멈춘다.
    if (blob.type !== WEBP) throw new UploadError('이 브라우저는 WebP를 만들지 못합니다. 크롬이나 엣지에서 다시 해 주세요.');
    if (blob.size <= MAX_BYTES) return blob;
  }
  throw new UploadError('사진을 2 MB 아래로 줄이지 못했습니다.');
}

/** Long side 1280 px and 128 px WebP, EXIF orientation applied (canvas output carries no EXIF/GPS). */
export async function toWebpVariants(bytes: Uint8Array): Promise<{ full: Blob; thumb: Blob }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' });
  } catch {
    throw new DecodeError('이 브라우저가 사진을 열지 못했습니다.');
  }
  try {
    return { full: await variant(bitmap, FULL), thumb: await variant(bitmap, THUMB) };
  } finally {
    bitmap.close();
  }
}

// ---------------------------------------------------------------------------
// One photo
// ---------------------------------------------------------------------------

export interface PhotoOutcome {
  /** Set when the photo was uploaded but its old files could not be removed (the photo itself is fine). */
  warning: string | null;
}

/** Upload two WebP files → upsert the row → (replace) remove the old files. Throws UploadError/DecodeError. */
export async function uploadOne(c: PhotoClient, item: PlanItem, bytes: Uint8Array): Promise<PhotoOutcome> {
  const bucket = c.storage.from(PHOTO_BUCKET);
  const steps = uploadSteps(item, (path) => bucket.getPublicUrl(path).data.publicUrl);
  if (!steps) return { warning: null };
  const variants = await toWebpVariants(bytes);
  for (const u of steps.uploads) {
    const { error } = await bucket.upload(u.path, variants[u.variant], { upsert: true, contentType: WEBP, cacheControl: '31536000' });
    if (error) fail(error as { message?: string; statusCode?: string });
  }
  const { data, error } = await c.from(PHOTO_TABLE).upsert(steps.row, { onConflict: 'id' }).select('id');
  if (error) fail(error);
  // RLS가 막으면 오류 없이 0줄일 수 있다: 관리자가 아니다.
  if (!data || (data as unknown[]).length === 0) fail({ code: '42501' });
  if (steps.removeAfter.length > 0) {
    const { error: removeError } = await bucket.remove(steps.removeAfter);
    if (removeError) return { warning: `${item.photo.id}: 사진은 바뀌었지만 옛 파일을 지우지 못했습니다(${steps.removeAfter.join(', ')}).` };
  }
  return { warning: null };
}
