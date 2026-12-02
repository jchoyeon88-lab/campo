// 사진에서 색으로 채운 네모난 블록(부스)을 찾는다.
// 색 덩어리의 볼록 껍질을 구하고, 껍질을 감싸는 가장 작은 직사각형(회전 포함)을 부스 자리로 본다.
import { findColorComponents, pixelXY, type ColorTarget, type RgbaImage } from './image.ts';

export interface DetectedBlock {
  key: string;
  pixels: number;
  /** 사진 픽셀 꼭짓점 4개(차례대로, 닫지 않음). */
  corners: [number, number][];
  center: [number, number];
  widthPx: number;
  heightPx: number;
  /** 긴 변이 가리키는 방향(0~180도, 사진 기준). */
  angleDeg: number;
  /** 덩어리 픽셀 수 / 사각형 넓이. 네모가 아니면 작다. */
  fill: number;
}

export interface BlockOptions {
  minPixels?: number;
  /** 긴 변 / 짧은 변 상한. 길쭉한 줄을 부스로 잡지 않는다. */
  maxAspect?: number;
  /** 채움 비율 하한. */
  minFill?: number;
}

/** target 색으로 칠한 블록들. 줄(thin한 선)은 채움 비율·모양에서 걸러진다. */
export function detectBlocks(image: RgbaImage, targets: readonly ColorTarget[], options: BlockOptions = {}): DetectedBlock[] {
  const minPixels = options.minPixels ?? 120;
  const maxAspect = options.maxAspect ?? 6;
  const minFill = options.minFill ?? 0.55;
  const result: DetectedBlock[] = [];
  for (const component of findColorComponents(image, targets, { minPixels })) {
    const hull = convexHull(component.pixels.map((pixel) => pixelXY(image, pixel)));
    if (hull.length < 3) continue;
    const rect = minAreaRect(hull);
    if (rect === null) continue;
    const long = Math.max(rect.width, rect.height);
    const short = Math.min(rect.width, rect.height);
    if (short < 3) continue;
    const fill = component.pixels.length / (rect.width * rect.height);
    if (long / short > maxAspect || fill < minFill) continue;
    const angle = rect.width >= rect.height
      ? Math.atan2(rect.corners[1]![1] - rect.corners[0]![1], rect.corners[1]![0] - rect.corners[0]![0])
      : Math.atan2(rect.corners[3]![1] - rect.corners[0]![1], rect.corners[3]![0] - rect.corners[0]![0]);
    result.push({
      key: component.key,
      pixels: component.pixels.length,
      corners: rect.corners,
      center: rect.center,
      widthPx: long,
      heightPx: short,
      angleDeg: ((angle * 180) / Math.PI + 180) % 180,
      fill,
    });
  }
  return result;
}

/** Andrew monotone chain. 점은 [x, y]. */
export function convexHull(points: readonly [number, number][]): [number, number][] {
  if (points.length < 3) return points.map((p) => [p[0], p[1]]);
  const sorted = [...points].sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (o: [number, number], a: [number, number], b: [number, number]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

interface MinAreaRectResult {
  corners: [number, number][];
  center: [number, number];
  width: number;
  height: number;
}

/** 껍질을 감싸는 가장 작은 직사각형. 껍질의 각 변 방향으로 돌려 보고 가장 작은 것을 고른다. */
export function minAreaRect(hull: readonly [number, number][]): MinAreaRectResult | null {
  if (hull.length < 3) return null;
  let best: MinAreaRectResult | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const p of hull) {
      const x = p[0] * cos - p[1] * sin;
      const y = p[0] * sin + p[1] * cos;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const area = width * height;
    if (area >= bestArea) continue;
    bestArea = area;
    // 되돌리기: 회전시킨 좌표의 네 모서리를 원래 각도로 돌린다.
    const cosBack = Math.cos(angle);
    const sinBack = Math.sin(angle);
    const fromLocal = (x: number, y: number): [number, number] => [x * cosBack - y * sinBack, x * sinBack + y * cosBack];
    const corners = [fromLocal(minX, minY), fromLocal(maxX, minY), fromLocal(maxX, maxY), fromLocal(minX, maxY)];
    best = {
      corners,
      center: [(corners[0]![0] + corners[2]![0]) / 2, (corners[0]![1] + corners[2]![1]) / 2],
      width,
      height,
    };
  }
  return best;
}
