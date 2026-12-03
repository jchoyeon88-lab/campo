// 사진(축제 배치도·안내판) 위의 점을 지도 좌표로 옮기는 변환.
// 주변 건물 모서리처럼 사진과 지도에서 모두 아는 점(기준점)을 2~4개 이상 주면,
//   기준점 2개 → 닮음변환(회전·확대·이동)
//   기준점 3개 → 아핀변환(기울어진 사진의 평행 이동까지)
//   기준점 4개 이상 → 호모그래피(비스듬히 찍은 사진의 원근까지)
// 를 최소제곱으로 맞춘다. 모든 계산은 캠퍼스 중심의 국소 미터 평면에서 한다.
import type { PhotoAnchor } from '../types.ts';
import type { LocalFrame, XY } from '../../plaza/geometry.ts';

export type TransformModel = 'similarity' | 'affine' | 'homography';

export interface ImageMapTransform {
  model: TransformModel;
  /** 사진 픽셀 [x, y] → 지도 국소 평면 [동, 북](m). */
  toMapXY(image: readonly [number, number]): XY;
  /** 지도 국소 평면 [동, 북](m) → 사진 픽셀. 변환이 뒤집히지 않으면 null. */
  toImage(xy: readonly [number, number]): [number, number] | null;
  /** 기준점에서의 오차 제곱평균(m). 사진이 휘었거나 기준점을 잘못 찍었으면 커진다. */
  residualM: number;
  /** 맞출 때 쓴 기준점 수. */
  anchors: number;
}

export interface FitOptions {
  /** auto: 기준점 수에 맞춰 고른다(기본). */
  model?: 'auto' | TransformModel;
}

export type FitResult = { ok: true; transform: ImageMapTransform } | { ok: false; problem: string };

/** 기준점이 이보다 가까우면 같은 점으로 본다(픽셀). */
const MIN_ANCHOR_GAP_PX = 2;
/** 이 거리보다 크게 어긋나면 기준점을 다시 찍어야 한다(m). */
export const FIT_WARN_RESIDUAL_M = 3;
const NO_TRANSFORM_MESSAGE = '사진과 지도를 맞추려면 기준점이 2개 이상 필요합니다. 건물 모서리처럼 사진과 지도에서 모두 아는 점을 찍어 주세요.';

/**
 * 기준점으로 사진→지도 변환을 맞춘다.
 * 사진 좌표는 픽셀(왼쪽 위 원점, y 아래로 증가), 지도 좌표는 frame이 정한 국소 평면이다.
 */
export function fitImageToMap(anchors: readonly PhotoAnchor[], frame: LocalFrame, options: FitOptions = {}): FitResult {
  const usable = anchors.filter((a) => Number.isFinite(a.image[0]) && Number.isFinite(a.image[1]));
  if (usable.length < 2) return { ok: false, problem: NO_TRANSFORM_MESSAGE };
  if (hasDuplicateImagePoints(usable)) {
    return { ok: false, problem: '기준점 두 곳이 사진에서 같은 자리에 있습니다. 서로 떨어진 점을 찍어 주세요.' };
  }

  const image = usable.map((a) => [a.image[0], a.image[1]] as XY);
  const map = usable.map((a) => frame.toXY(a.map));
  const requested = options.model ?? 'auto';
  const model: TransformModel = requested === 'auto' ? (usable.length >= 4 ? 'homography' : usable.length === 3 ? 'affine' : 'similarity') : requested;

  let H: number[] | null;
  if (model === 'similarity') H = similarityFromTwoPoints(image[0]!, image[1]!, map[0]!, map[1]!);
  else if (model === 'affine') H = affineLeastSquares(image, map);
  else H = homographyLeastSquares(image, map);
  if (H === null) {
    const why = model === 'similarity'
      ? '기준점 두 곳이 사진에서 같은 자리입니다.'
      : '기준점이 한 직선 위에 있거나 너무 가까워 변환을 계산할 수 없습니다.';
    return { ok: false, problem: `${why} 사진에서 서로 떨어진 건물 모서리를 골라 주세요.` };
  }

  const invertible = invert3(H);
  let total = 0;
  for (let i = 0; i < image.length; i++) {
    const [x, y] = applyH(H, image[i]![0], image[i]![1]);
    total += (x - map[i]![0]) ** 2 + (y - map[i]![1]) ** 2;
  }
  const residualM = Math.sqrt(total / image.length);

  return {
    ok: true,
    transform: {
      model,
      toMapXY: (p) => applyH(H, p[0], p[1]),
      toImage: invertible === null ? () => null : (p) => applyH(invertible, p[0], p[1]),
      residualM,
      anchors: image.length,
    },
  };
}

/** 변환이 맞는지 사람에게 알릴 문장(없으면 null). */
export function fitWarning(transform: ImageTransformSummary): string | null {
  if (transform.residualM <= FIT_WARN_RESIDUAL_M) return null;
  return `기준점 ${transform.anchors}곳에서 평균 ${transform.residualM.toFixed(1)} m 어긋납니다. 사진이 기울었거나 기준점이 잘못 찍혔을 수 있으니 확인해 주세요.`;
}

type ImageTransformSummary = Pick<ImageMapTransform, 'residualM' | 'anchors'>;

// ---- 행렬 ----

/** H는 행 우선 3×3. [u, v, w] = H·[x, y, 1], 결과는 (u/w, v/w). */
function applyH(H: readonly number[], x: number, y: number): XY {
  const w = H[6]! * x + H[7]! * y + H[8]!;
  if (Math.abs(w) < 1e-12) {
    // 소실점 근처: 원근 항을 버리고 앞의 두 줄만 쓴다(지도 밖 좌표를 피한다).
    return [H[0]! * x + H[1]! * y + H[2]!, H[3]! * x + H[4]! * y + H[5]!];
  }
  return [(H[0]! * x + H[1]! * y + H[2]!) / w, (H[3]! * x + H[4]! * y + H[5]!) / w];
}

/** 기준점 2개로 닮음변환(회전·확대·이동). */
function similarityFromTwoPoints(p1: XY, p2: XY, q1: XY, q2: XY): number[] | null {
  const dp = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  const dq = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]);
  if (dp < MIN_ANCHOR_GAP_PX || dq === 0) return null;
  const angle = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]) - Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
  const s = dq / dp;
  const cos = s * Math.cos(angle);
  const sin = s * Math.sin(angle);
  // q = R·p + t
  const tx = q1[0] - (cos * p1[0] - sin * p1[1]);
  const ty = q1[1] - (sin * p1[0] + cos * p1[1]);
  return [cos, -sin, tx, sin, cos, ty, 0, 0, 1];
}

/** 아핀변환 최소제곱: u = a x + b y + c, v = d x + e y + f. */
function affineLeastSquares(image: readonly XY[], map: readonly XY[]): number[] | null {
  const normal = zeros(3);
  const rhsU = [0, 0, 0];
  const rhsV = [0, 0, 0];
  for (let i = 0; i < image.length; i++) {
    const [x, y] = image[i]!;
    const row = [x, y, 1];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) normal[r]![c]! += row[r]! * row[c]!;
      rhsU[r]! += row[r]! * map[i]![0];
      rhsV[r]! += row[r]! * map[i]![1];
    }
  }
  const u = solveLinear(normal, rhsU);
  const v = solveLinear(normal, rhsV);
  if (u === null || v === null) return null;
  return [u[0]!, u[1]!, u[2]!, v[0]!, v[1]!, v[2]!, 0, 0, 1];
}

/** 호모그래피 최소제곱(DLT, h33 = 1). 좌표를 정규화해 수치를 안정시킨다. */
function homographyLeastSquares(image: readonly XY[], map: readonly XY[]): number[] | null {
  const ti = normalization(image);
  const tm = normalization(map);
  if (ti === null || tm === null) return null;
  const pi = image.map((p) => applyH(ti, p[0], p[1]));
  const qm = map.map((p) => applyH(tm, p[0], p[1]));

  const normal = zeros(8);
  const rhs = new Array<number>(8).fill(0);
  for (let i = 0; i < pi.length; i++) {
    const [x, y] = pi[i]!;
    const [u, v] = qm[i]!;
    addRow(normal, rhs, [x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    addRow(normal, rhs, [0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const h = solveLinear(normal, rhs);
  if (h === null) return null;
  const Hn = [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
  const invTm = invert3(tm);
  if (invTm === null) return null;
  // H = inv(Tm) · Hn · Ti
  return multiply3(invTm, multiply3(Hn, ti));
}

/** 좌표 정규화(평균 0, 평균 거리 √2). */
function normalization(points: readonly XY[]): number[] | null {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p[0], 0) / n;
  const my = points.reduce((s, p) => s + p[1], 0) / n;
  const meanDist = points.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / n;
  if (meanDist < 1e-9) return null;
  const s = Math.SQRT2 / meanDist;
  return [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1];
}

function addRow(normal: number[][], rhs: number[], row: number[], value: number): void {
  for (let r = 0; r < row.length; r++) {
    for (let c = 0; c < row.length; c++) normal[r]![c]! += row[r]! * row[c]!;
    rhs[r]! += row[r]! * value;
  }
}

function multiply3(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) sum += a[r * 3 + k]! * b[k * 3 + c]!;
      out[r * 3 + c] = sum;
    }
  }
  return out;
}

/** 3×3 역행렬. 특이하면 null. */
function invert3(m: readonly number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const inv = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ].map((v) => v / det);
  return inv;
}

/** 가우스 소거(부분 피벗)로 A·x = b를 푼다. 특이하면 null. */
function solveLinear(A: number[][], b: readonly number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, r) => [...row, b[r]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const p = m[col]!;
    const pivotValue = p[col]!;
    for (let c = col; c <= n; c++) p[c] = p[c]! / pivotValue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r]![col]!;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) m[r]![c]! -= factor * p[c]!;
    }
  }
  return m.map((row) => row[n]!);
}

function zeros(n: number): number[][] {
  return Array.from({ length: n }, () => new Array<number>(n).fill(0));
}

function hasDuplicateImagePoints(anchors: readonly PhotoAnchor[]): boolean {
  for (let i = 0; i < anchors.length; i++) {
    for (let j = i + 1; j < anchors.length; j++) {
      const a = anchors[i]!.image;
      const b = anchors[j]!.image;
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < MIN_ANCHOR_GAP_PX) return true;
    }
  }
  return false;
}
