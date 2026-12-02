// 그린 대기열 선 → 오버레이 변환: 방향, 게이트 앞 점선, 색 맞추기, 사람이 확인할 메모.
import { describe, expect, it } from 'vitest';
import distance from '@turf/distance';
import { localFrame } from '../../src/plaza/geometry.ts';
import type { Position } from '../../src/types.ts';
import { overlayFromDrawnQueues, DRAWN_GAP_MAX_M } from '../../src/festival/fromDrawn.ts';
import { parseFestivalOverlay, queueEndpoints } from '../../src/festival/overlay.ts';
import type { FestivalGate } from '../../src/festival/types.ts';

const frame = localFrame([127.045, 37.5572]);
const pos = (x: number, y: number): Position => frame.toPos(x, y);

const GATES: FestivalGate[] = [
  { id: 'gate-a', label: 'GATE A', zone: '한양존', color: '#FACC15', node_id: 'n_a', position: pos(0, 0) },
  { id: 'gate-b', label: 'GATE B', zone: '한양존', color: '#F97316', node_id: 'n_b', position: pos(20, 15) },
];

const input = (polyline: Position[], extra: Partial<Parameters<typeof overlayFromDrawnQueues>[0]['queues'][number]> = {}) => ({
  campus_id: 'hanyang-seoul-festival',
  gates: GATES,
  queues: [{
    id: 'queue-yellow',
    gate_id: 'gate-a',
    label: '역사관 쪽 대기열',
    color_name: '노랑',
    color: '#FACC15',
    from_node_id: 'n_start',
    to_node_id: 'n_a',
    polyline,
    gate_position: pos(0, 0),
    ...extra,
  }],
});

describe('overlayFromDrawnQueues', () => {
  it('그린 선을 그대로 옮기고 게이트에 붙인다', () => {
    const { overlay, notes } = overlayFromDrawnQueues(input([pos(-30, 40), pos(-10, 30), pos(-2, 4), pos(0, 0)]));
    expect(notes).toEqual([]);
    expect(overlay.draft).toBe(true);
    const queue = overlay.queues[0]!;
    expect(queue.color).toBe('#FACC15');
    expect(queue.from_node_id).toBe('n_start');
    expect(queue.to_node_id).toBe('n_a');
    expect(queue.segments).toHaveLength(1);
    expect(queue.segments[0]!.type).toBe('line');
    const ends = queueEndpoints(queue)!;
    expect(distance(ends.end, pos(0, 0), { units: 'meters' })).toBeLessThan(0.01);
    expect(parseFestivalOverlay(overlay).problems).toEqual([]);
  });

  it('시작과 끝이 뒤집혀 그려졌으면 게이트 쪽을 끝으로 맞춘다', () => {
    const { overlay } = overlayFromDrawnQueues(input([pos(0, 0), pos(-2, 4), pos(-10, 30), pos(-30, 40)]));
    const ends = queueEndpoints(overlay.queues[0]!)!;
    expect(distance(ends.end, pos(0, 0), { units: 'meters' })).toBeLessThan(0.01);
    expect(distance(ends.start, pos(-30, 40), { units: 'meters' })).toBeLessThan(0.01);
  });

  it('게이트 앞에서 끊긴 선은 점 + 점선 구간으로 잇고 알린다', () => {
    const { overlay, notes } = overlayFromDrawnQueues(input([pos(-30, 40), pos(-6, 8)]));
    const queue = overlay.queues[0]!;
    expect(queue.segments).toHaveLength(2);
    const gap = queue.segments[1]!;
    expect(gap.type).toBe('dashed_gap');
    expect(distance(gap.coordinates[0]!, pos(-6, 8), { units: 'meters' })).toBeLessThan(0.01);
    expect(distance(gap.coordinates[1]!, pos(0, 0), { units: 'meters' })).toBeLessThan(0.01);
    expect(notes.join('\n')).toContain('점선');
  });

  it('게이트에서 너무 멀리 끝나면 선을 늘이지 않고 알린다', () => {
    const far = pos(-DRAWN_GAP_MAX_M - 5, 0);
    const { overlay, notes } = overlayFromDrawnQueues(input([pos(-60, 30), far]));
    expect(overlay.queues[0]!.segments).toHaveLength(1);
    expect(notes.join('\n')).toContain('게이트까지 이어야');
  });

  it('게이트 색과 다른 색은 게이트 색으로 바꾸고 알린다', () => {
    const { overlay, notes } = overlayFromDrawnQueues(input([pos(-30, 40), pos(0, 0)], { color: '#112233' }));
    expect(overlay.queues[0]!.color).toBe('#FACC15');
    expect(notes.join('\n')).toContain('#112233');
    // color_name은 안내 이미지의 이름 그대로 남는다.
    expect(overlay.queues[0]!.color_name).toBe('노랑');
  });

  it('없는 게이트를 가리키면 그 대기열만 빼고 알린다', () => {
    const { overlay, notes } = overlayFromDrawnQueues(input([pos(-30, 40), pos(0, 0)], { gate_id: 'gate-x' }));
    expect(overlay.queues).toEqual([]);
    expect(notes.join('\n')).toContain('gate-x');
  });
});
