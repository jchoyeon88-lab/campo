// 사진에서 줄 따라가기·블록 찾기: 색 덩어리, 길이·두께, 회전한 사각형.
import { describe, expect, it } from 'vitest';
import { blankImage, findColorComponents, paintLine, paintPixel, paintRect, type ColorTarget, type MutableRgbaImage } from '../../src/festival/photo/image.ts';
import { traceStrokes } from '../../src/festival/photo/trace.ts';
import { detectBlocks } from '../../src/festival/photo/blocks.ts';

const ORANGE: [number, number, number] = [255, 140, 0];
const PURPLE: [number, number, number] = [128, 0, 255];
const TEAL: [number, number, number] = [0, 150, 150];
const RED: [number, number, number] = [200, 40, 40];

const target = (key: string, rgb: [number, number, number]): ColorTarget => ({ key, rgb });

/** 회전한 채운 사각형을 그린다(축에 맞지 않은 부스). */
function paintRotatedRect(image: MutableRgbaImage, cx: number, cy: number, width: number, height: number, angleDeg: number, rgb: [number, number, number]): void {
  const angle = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  for (let y = Math.floor(cy - width); y <= Math.ceil(cy + width); y++) {
    for (let x = Math.floor(cx - width); x <= Math.ceil(cx + width); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const u = dx * cos - dy * sin;
      const v = dx * sin + dy * cos;
      if (Math.abs(u) <= width / 2 && Math.abs(v) <= height / 2) paintPixel(image, x, y, rgb);
    }
  }
}

describe('색 덩어리 찾기', () => {
  it('가까운 색을 같은 색으로 묶고, 작은 얼룩은 버린다', () => {
    const image = blankImage(60, 40);
    paintRect(image, 10, 10, 8, 8, [250, 150, 10]); // ORANGE와 가까운 색
    paintPixel(image, 40, 30, ORANGE); // 1픽셀 얼룩
    const components = findColorComponents(image, [target('orange', ORANGE)], { minPixels: 10 });
    expect(components).toHaveLength(1);
    expect(components[0]!.key).toBe('orange');
    expect(components[0]!.pixels).toHaveLength(64);
    expect(findColorComponents(image, [target('orange', ORANGE)], { minPixels: 1 })).toHaveLength(2);
  });
});

describe('줄 따라가기(traceStrokes)', () => {
  const image = blankImage(260, 200);
  paintLine(image, 20, 20, 140, 20, ORANGE, 2);
  paintLine(image, 140, 20, 140, 140, ORANGE, 2);
  paintLine(image, 30, 170, 90, 170, PURPLE, 2);
  paintLine(image, 120, 170, 180, 170, PURPLE, 2);
  paintRect(image, 180, 30, 40, 24, TEAL);
  paintRotatedRect(image, 210, 110, 50, 30, 30, RED);

  it('꺾인 주황 줄을 한 줄로 따라가 길이·두께를 잰다', () => {
    const strokes = traceStrokes(image, [target('orange', ORANGE)], { minPixels: 30 });
    expect(strokes).toHaveLength(1);
    const stroke = strokes[0]!;
    expect(stroke.key).toBe('orange');
    expect(stroke.lengthPx).toBeGreaterThan(220);
    expect(stroke.lengthPx).toBeLessThan(260);
    expect(stroke.widthPx).toBeGreaterThan(1.4);
    expect(stroke.widthPx).toBeLessThan(4);
    const ends = [stroke.points[0]!, stroke.points[stroke.points.length - 1]!];
    const near = (x: number, y: number) => ends.some((p) => Math.hypot(p[0] - x, p[1] - y) < 4);
    expect(near(20, 20)).toBe(true);
    expect(near(140, 140)).toBe(true);
    // 꺾인 점 근처를 지난다.
    expect(stroke.points.some((p) => Math.hypot(p[0] - 140, p[1] - 20) < 6)).toBe(true);
  });

  it('끊긴 보라 줄은 두 줄로 나눠 찾는다(잇는 일은 초안 만들기가 한다)', () => {
    const strokes = traceStrokes(image, [target('purple', PURPLE)], { minPixels: 30 });
    expect(strokes).toHaveLength(2);
    for (const stroke of strokes) {
      const xs = stroke.points.map((p) => p[0]);
      const span = Math.max(...xs) - Math.min(...xs);
      expect(span).toBeGreaterThan(55);
      expect(span).toBeLessThan(70);
      expect(stroke.lengthPx).toBeGreaterThan(50);
      expect(stroke.lengthPx).toBeLessThan(70);
    }
  });

  it('색을 정하지 않은 덩어리(부스)는 줄로 잡지 않는다(폭이 넓다)', () => {
    // 초록 블록을 줄 색으로 넘기면 폭이 넓어 draft가 거른다. 여기서는 폭 추정만 확인한다.
    const strokes = traceStrokes(image, [target('teal', TEAL)], { minPixels: 30 });
    expect(strokes).toHaveLength(1);
    expect(strokes[0]!.widthPx).toBeGreaterThan(8);
  });
});

describe('부스 블록 찾기(detectBlocks)', () => {
  it('축에 맞춘 사각형의 크기와 방향을 잰다', () => {
    const image = blankImage(200, 120);
    paintRect(image, 40, 30, 40, 24, TEAL);
    const blocks = detectBlocks(image, [target('booth', TEAL)], { minPixels: 100 });
    expect(blocks).toHaveLength(1);
    const block = blocks[0]!;
    expect(block.widthPx).toBeGreaterThan(38);
    expect(block.widthPx).toBeLessThan(42);
    expect(block.heightPx).toBeGreaterThan(22);
    expect(block.heightPx).toBeLessThan(26);
    expect(block.fill).toBeGreaterThan(0.9);
    expect(Math.min(block.angleDeg, 180 - block.angleDeg)).toBeLessThan(3);
    expect(Math.abs(block.center[0] - 60)).toBeLessThan(1.5);
    expect(Math.abs(block.center[1] - 42)).toBeLessThan(1.5);
  });

  it('비스듬한 사각형의 각도를 찾는다', () => {
    const image = blankImage(260, 220);
    paintRotatedRect(image, 140, 110, 50, 30, 30, RED);
    const blocks = detectBlocks(image, [target('food', RED)], { minPixels: 200 });
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.angleDeg).toBeCloseTo(30, 0);
    expect(blocks[0]!.widthPx).toBeGreaterThan(48);
    expect(blocks[0]!.heightPx).toBeGreaterThan(28);
  });

  it('길쭉한 줄은 부스로 잡지 않는다', () => {
    const image = blankImage(260, 60);
    paintLine(image, 20, 30, 220, 30, ORANGE, 3);
    expect(detectBlocks(image, [target('line', ORANGE)], { minPixels: 100 })).toHaveLength(0);
  });
});
