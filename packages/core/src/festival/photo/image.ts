// 사진 픽셀 다루기: 색 분류와 이어진 덩어리(connected component) 찾기.
// 사진 한 장에서 색이 다른 줄·블록을 찾는 첫 단계다. 외부 라이브러리 없이 순수 TypeScript로 돈다.
export interface RgbaImage {
  width: number;
  height: number;
  /** RGBA 4바이트씩, 왼쪽 위부터 행 순서. */
  data: ArrayLike<number>;
}

/** 그릴 수 있는 사진(테스트·미리보기에서 만든 것). */
export interface MutableRgbaImage {
  width: number;
  height: number;
  data: { [index: number]: number; length: number };
}

export interface ColorTarget {
  /** 이 색의 이름(게이트 id·부스 종류 등 부르는 쪽이 정한다). */
  key: string;
  rgb: readonly [number, number, number];
  /** 이 거리(0~441) 안의 색을 같은 색으로 본다. 기본 DEFAULT_COLOR_TOLERANCE. */
  tolerance?: number;
}

/** RGB 유클리드 거리 허용값. 인쇄물을 찍은 사진의 색 번짐을 넘기고 다른 색과는 갈라지는 값. */
export const DEFAULT_COLOR_TOLERANCE = 70;

export interface ColorComponent {
  key: string;
  /** 픽셀 인덱스(y * width + x) 목록. */
  pixels: number[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 한 픽셀의 색 이름. 어느 target과도 tolerance 밖이면 null. */
export function classifyColor(r: number, g: number, b: number, targets: readonly ColorTarget[]): string | null {
  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const target of targets) {
    const tolerance = target.tolerance ?? DEFAULT_COLOR_TOLERANCE;
    const d = Math.hypot(r - target.rgb[0], g - target.rgb[1], b - target.rgb[2]);
    if (d <= tolerance && d < bestDistance) {
      best = target.key;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * 사진에서 target 색으로 칠해진 이어진 덩어리를 모두 찾는다(8방향).
 * minPixels보다 작은 얼룩(인쇄 번짐·먼지)은 버린다.
 */
export function findColorComponents(image: RgbaImage, targets: readonly ColorTarget[], options: { minPixels?: number } = {}): ColorComponent[] {
  const { width, height, data } = image;
  const minPixels = Math.max(1, options.minPixels ?? 24);
  const keyIndex = new Map(targets.map((t, i) => [t.key, i] as const));
  const labels = new Int16Array(width * height); // 0 = 배경, i + 1 = targets[i]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = data[i + 3] ?? 255;
      if (alpha < 128) continue;
      const key = classifyColor(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0, targets);
      if (key === null) continue;
      labels[y * width + x] = (keyIndex.get(key) ?? 0) + 1;
    }
  }

  const seen = new Uint8Array(width * height);
  const components: ColorComponent[] = [];
  const stack: number[] = [];
  for (let start = 0; start < labels.length; start++) {
    const label = labels[start]!;
    if (label === 0 || seen[start] === 1) continue;
    const pixels: number[] = [];
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const index = stack.pop()!;
      const x = index % width;
      const y = (index - x) / width;
      pixels.push(index);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (seen[next] === 1 || labels[next] !== label) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    if (pixels.length < minPixels) continue;
    components.push({ key: targets[label - 1]!.key, pixels, minX, minY, maxX, maxY });
  }
  return components;
}

/** 픽셀 인덱스를 [x, y]로. */
export function pixelXY(image: RgbaImage, index: number): [number, number] {
  const x = index % image.width;
  return [x, (index - x) / image.width];
}

/** 빈 사진(RGBA). 테스트와 미리보기에서 쓴다. */
export function blankImage(width: number, height: number, rgba: readonly [number, number, number, number] = [255, 255, 255, 255]): MutableRgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgba[0];
    data[i + 1] = rgba[1];
    data[i + 2] = rgba[2];
    data[i + 3] = rgba[3];
  }
  return { width, height, data };
}

/** 사진에 점을 찍는다(테스트에서 가짜 안내판을 그릴 때). */
export function paintPixel(image: MutableRgbaImage, x: number, y: number, rgb: readonly [number, number, number]): void {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const i = (y * image.width + x) * 4;
  image.data[i] = rgb[0];
  image.data[i + 1] = rgb[1];
  image.data[i + 2] = rgb[2];
  image.data[i + 3] = 255;
}

/** 사진에 두 점을 잇는 두께 thick 픽셀의 선을 긋는다(테스트·미리보기용). */
export function paintLine(image: MutableRgbaImage, x1: number, y1: number, x2: number, y2: number, rgb: readonly [number, number, number], thick = 2): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
  const half = (thick - 1) / 2;
  for (let i = 0; i <= steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    for (let dy = -Math.ceil(half); dy <= Math.ceil(half); dy++) {
      for (let dx = -Math.ceil(half); dx <= Math.ceil(half); dx++) paintPixel(image, Math.round(x + dx), Math.round(y + dy), rgb);
    }
  }
}

/** 사진에 채운 사각형을 그린다(테스트·미리보기용). 꼭짓점은 회전 없이 축에 맞춘다. */
export function paintRect(image: MutableRgbaImage, x: number, y: number, width: number, height: number, rgb: readonly [number, number, number]): void {
  for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) paintPixel(image, xx, yy, rgb);
}
