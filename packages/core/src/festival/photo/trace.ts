// 색으로 칠해진 줄을 사진에서 따라가 점의 차례로 바꾼다(대기열 줄 인식).
// 덩어리를 작은 칸으로 나누고, 칸 그래프에서 가장 먼 두 칸을 잇는 경로(지름길)를 줄로 삼는다.
// 줄이 끊겨 있으면 덩어리가 따로 생기므로, 이어 붙이는 일은 부르는 쪽(draft.ts)이 점선 구간으로 한다.
import { findColorComponents, pixelXY, type ColorComponent, type ColorTarget, type RgbaImage } from './image.ts';

export interface TracedStroke {
  key: string;
  /** 덩어리의 픽셀 수. */
  pixels: number;
  /** 사진 픽셀 [x, y] 차례로. */
  points: [number, number][];
  /** 선 두께 추정(픽셀) = 넓이 / 길이. */
  widthPx: number;
  /** 줄을 따라 잰 길이(픽셀). */
  lengthPx: number;
  /** 양 끝이 붙어 있는 고리 모양인가. */
  closed: boolean;
}

export interface TraceOptions {
  /** 이보다 작은 얼룩은 버린다(픽셀). */
  minPixels?: number;
  /** 줄을 따라갈 때 쓰는 칸 크기(픽셀). 작을수록 촘촘하다. */
  cellPx?: number;
  /** 점을 줄이는 허용 오차(픽셀). */
  simplifyPx?: number;
}

/** target 색마다 줄을 따라간 결과. 색 하나에 여러 줄(끊긴 줄)이 나올 수 있다. */
export function traceStrokes(image: RgbaImage, targets: readonly ColorTarget[], options: TraceOptions = {}): TracedStroke[] {
  const cellPx = Math.max(1, Math.round(options.cellPx ?? 2));
  const simplifyPx = Math.max(0, options.simplifyPx ?? 1.5);
  const components = findColorComponents(image, targets, { minPixels: options.minPixels ?? 24 });
  return components
    .map((component) => strokeOf(image, component, cellPx, simplifyPx))
    .filter((stroke): stroke is TracedStroke => stroke !== null);
}

function strokeOf(image: RgbaImage, component: ColorComponent, cellPx: number, simplifyPx: number): TracedStroke | null {
  const cells = new Map<number, number>(); // cell index -> 픽셀 수
  const cols = Math.ceil(image.width / cellPx) + 1;
  for (const pixel of component.pixels) {
    const [x, y] = pixelXY(image, pixel);
    const cell = Math.floor(y / cellPx) * cols + Math.floor(x / cellPx);
    cells.set(cell, (cells.get(cell) ?? 0) + 1);
  }
  const cellList = [...cells.keys()];
  if (cellList.length === 0) return null;

  // 칸 그래프(8방향)
  const neighbours = new Map<number, number[]>();
  for (const cell of cellList) neighbours.set(cell, []);
  for (const cell of cellList) {
    const cx = cell % cols;
    const cy = (cell - cx) / cols;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0) continue;
        const next = ny * cols + nx;
        if (cells.has(next)) neighbours.get(cell)!.push(next);
      }
    }
  }

  const path = longestPath(neighbours, cellList);
  const points = path.map((cell) => cellCenter(cell, cols, cellPx, image));
  const simplified = simplify(points, simplifyPx);
  let lengthPx = 0;
  for (let i = 1; i < simplified.length; i++) {
    lengthPx += Math.hypot(simplified[i]![0] - simplified[i - 1]![0], simplified[i]![1] - simplified[i - 1]![1]);
  }
  const widthPx = lengthPx > 0 ? component.pixels.length / lengthPx : Math.sqrt(component.pixels.length);
  const first = simplified[0]!;
  const last = simplified[simplified.length - 1]!;
  const closed = simplified.length > 4 && Math.hypot(last[0] - first[0], last[1] - first[1]) <= cellPx * 1.5 && component.pixels.length > 3 * lengthPx;
  return { key: component.key, pixels: component.pixels.length, points: simplified, widthPx, lengthPx, closed };
}

/** 그래프에서 가장 먼 두 칸을 잇는 경로(두 번의 BFS). */
function longestPath(neighbours: Map<number, number[]>, cells: readonly number[]): number[] {
  const far = (start: number): { node: number; parent: Map<number, number> } => {
    const parent = new Map<number, number>([[start, start]]);
    const queue = [start];
    let last = start;
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head]!;
      last = current;
      for (const next of neighbours.get(current) ?? []) {
        if (parent.has(next)) continue;
        parent.set(next, current);
        queue.push(next);
      }
    }
    return { node: last, parent };
  };
  const a = far(cells[0]!).node;
  const { node: b, parent } = far(a);
  const path = [b];
  let current = b;
  while (current !== a) {
    const next = parent.get(current);
    if (next === undefined) break;
    current = next;
    path.push(current);
  }
  return path.reverse();
}

function cellCenter(cell: number, cols: number, cellPx: number, image: RgbaImage): [number, number] {
  const cx = cell % cols;
  const cy = (cell - cx) / cols;
  const x = Math.min(image.width - 1, cx * cellPx + (cellPx - 1) / 2);
  const y = Math.min(image.height - 1, cy * cellPx + (cellPx - 1) / 2);
  return [x, y];
}

/** Ramer–Douglas–Peucker로 점을 줄인다. */
export function simplify(points: readonly [number, number][], tolerance: number): [number, number][] {
  if (tolerance <= 0 || points.length <= 2) return points.map((p) => [p[0], p[1]]);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let index = -1;
    let far = tolerance;
    for (let i = start + 1; i < end; i++) {
      const d = pointSegmentDistance(points[i]!, points[start]!, points[end]!);
      if (d > far) {
        far = d;
        index = i;
      }
    }
    if (index > 0) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i++) if (keep[i] === 1) out.push([points[i]![0], points[i]![1]]);
  return out;
}

function pointSegmentDistance(p: [number, number], a: [number, number], b: [number, number]): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const length2 = abx * abx + aby * aby;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / length2));
  return Math.hypot(p[0] - (a[0] + t * abx), p[1] - (a[1] + t * aby));
}
