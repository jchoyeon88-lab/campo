import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FESTIVAL_OVERLAY_FORMAT, overlayProblems, type FestivalOverlay, type Position } from '@campo/core';
import {
  addBoothFromRectangle,
  addGate,
  festivalCanonical,
  festivalChanged,
  festivalEditable,
  festivalHitAt,
  festivalSaveText,
  insertBoothCorner,
  insertQueueVertex,
  moveBooth,
  moveBoothCorner,
  moveQueueVertex,
  newFestivalOverlay,
  readFestivalOverlay,
  removeBoothCorner,
  removeQueueVertex,
  setBooth,
  setGate,
  setQueue,
  splitQueueSegment,
  toggleSegmentType,
} from '../src/model/festival.ts';
import { createSession } from '../src/model/session.ts';
import { defaultMeta } from '../src/model/session.ts';

const pos = (lng: number, lat: number): Position => [lng, lat];

/** A small overlay that passes the schema and the meaning checks. */
function sample(): FestivalOverlay {
  return {
    format: FESTIVAL_OVERLAY_FORMAT,
    campus_id: 'c1',
    gates: [
      { id: 'gate-a', label: 'GATE A', zone: '한양존', color: '#FACC15', node_id: 'n1', position: pos(127.045, 37.556) },
      { id: 'gate-b', label: 'GATE B', zone: '한양존', color: '#F97316', node_id: 'n2', position: pos(127.046, 37.556) },
    ],
    queues: [
      {
        id: 'queue-1', gate_id: 'gate-a', label: '노란 줄', color_name: '노랑', color: '#FACC15', width_m: 3,
        from_node_id: 'n0', to_node_id: 'n1',
        segments: [
          { type: 'line', coordinates: [pos(127.0451, 37.5561), pos(127.0452, 37.5562), pos(127.04503, 37.556)] },
          { type: 'dashed_gap', coordinates: [pos(127.04503, 37.556), pos(127.045, 37.556)], dash_m: 1.5, gap_m: 1.2, dot_radius_m: 0.8 },
        ],
      },
    ],
    booths: [
      {
        id: 'booth-001', name: '축구 유니폼', category: 'goods', gate_id: null, number: null, color: null,
        polygon: [pos(127.045, 37.556), pos(127.04505, 37.556), pos(127.04505, 37.55604), pos(127.045, 37.55604), pos(127.045, 37.556)],
      },
    ],
  };
}

const ok = (edit: { ok: boolean; overlay?: FestivalOverlay }) => {
  if (!edit.ok || !edit.overlay) throw new Error('expected an edit to succeed');
  return edit.overlay;
};

describe('reading and writing the overlay file', () => {
  it('reads a valid file and reports problems for a broken one', () => {
    const good = readFestivalOverlay(JSON.stringify(sample()));
    expect(good.problems).toEqual([]);
    expect(good.overlay?.gates).toHaveLength(2);

    const broken = readFestivalOverlay('{');
    expect(broken.overlay).toBeNull();
    expect(broken.problems[0]).toContain('JSON');
  });

  it('stamps the save date and tells whether the overlay changed', () => {
    const overlay = sample();
    const text = festivalSaveText(overlay, '2026-12-02');
    expect(text).toContain('"updated_at": "2026-12-02"');
    expect(festivalChanged(overlay, festivalCanonical(overlay))).toBe(false);
    const moved = ok(moveBooth(overlay, 'booth-001', 1, 0));
    expect(festivalChanged(moved, festivalCanonical(overlay))).toBe(true);
  });

  it('the session keeps the overlay file apart from the map data', () => {
    const session = createSession('c1', [
      { path: 'campus.json', text: JSON.stringify(defaultMeta('c1')) },
      { path: 'festival-overlay.json', text: JSON.stringify(sample()) },
    ]);
    expect(session.festival?.path).toBe('festival-overlay.json');
    expect(session.extras).toEqual([]);
    const empty = createSession('c1', [{ path: 'campus.json', text: JSON.stringify(defaultMeta('c1')) }]);
    expect(empty.festival).toBeNull();
  });
});

describe('gates', () => {
  it('adds a gate with an unused id and colour', () => {
    const overlay = ok(addGate(sample(), pos(127.047, 37.557)));
    const gate = overlay.gates[overlay.gates.length - 1]!;
    expect(gate.id).toBe('gate-c');
    expect(gate.label).toBe('GATE C');
    expect(['#FACC15', '#F97316']).not.toContain(gate.color);
    expect(overlayProblems(overlay)).toEqual([]);
  });

  it('a gate colour change carries to its queues, and a colour another gate uses is refused', () => {
    const overlay = ok(setGate(sample(), 'gate-a', { color: '#22c55e' }));
    expect(overlay.gates.find((g) => g.id === 'gate-a')!.color).toBe('#22C55E');
    expect(overlay.queues[0]!.color).toBe('#22C55E');
    expect(overlayProblems(overlay)).toEqual([]);

    const clash = setGate(sample(), 'gate-a', { color: '#F97316' });
    expect(clash.ok).toBe(false);
    if (!clash.ok) expect(clash.error).toContain('이미 같은 색');
  });
});

describe('queue line editing', () => {
  it('moves a shared end point in both segments', () => {
    const overlay = ok(moveQueueVertex(sample(), 'queue-1', 0, 2, pos(127.0451, 37.5561)));
    expect(overlay.queues[0]!.segments[0]!.coordinates[2]).toEqual([127.0451, 37.5561]);
    expect(overlay.queues[0]!.segments[1]!.coordinates[0]).toEqual([127.0451, 37.5561]);
  });

  it('inserts and removes vertices; a segment that would be left with one point goes', () => {
    const added = ok(insertQueueVertex(sample(), 'queue-1', 0, 0, pos(127.04515, 37.55615)));
    expect(added.queues[0]!.segments[0]!.coordinates).toHaveLength(4);

    const removed = ok(removeQueueVertex(sample(), 'queue-1', 1, 1));
    expect(removed.queues[0]!.segments).toHaveLength(1);

    const single: FestivalOverlay = { ...sample(), queues: [{ ...sample().queues[0]!, segments: [{ type: 'line', coordinates: [pos(127.045, 37.556), pos(127.0451, 37.5561)] }] }] };
    const refused = removeQueueVertex(single, 'queue-1', 0, 0);
    expect(refused.ok).toBe(false);
  });

  it('switches a segment between solid and dashed, and splits it in two', () => {
    const dashed = ok(toggleSegmentType(sample(), 'queue-1', 0));
    expect(dashed.queues[0]!.segments[0]!.type).toBe('dashed_gap');
    const solid = ok(toggleSegmentType(dashed, 'queue-1', 0));
    expect(solid.queues[0]!.segments[0]!.type).toBe('line');

    const split = ok(splitQueueSegment(sample(), 'queue-1', 0, 1));
    expect(split.queues[0]!.segments).toHaveLength(3);
    expect(split.queues[0]!.segments[0]!.coordinates).toHaveLength(2);
    expect(split.queues[0]!.segments[1]!.coordinates).toHaveLength(2);
    expect(overlayProblems(split)).toEqual([]);
  });

  it('takes queue labels and widths', () => {
    const overlay = ok(setQueue(sample(), 'queue-1', { label: '새 이름', width_m: 4.5 }));
    expect(overlay.queues[0]!.label).toBe('새 이름');
    expect(overlay.queues[0]!.width_m).toBe(4.5);
    expect(setQueue(sample(), 'queue-1', { width_m: 0 }).ok).toBe(false);
  });
});

describe('booths', () => {
  it('makes a closed rectangle from two corners', () => {
    const overlay = ok(addBoothFromRectangle(sample(), pos(127.0452, 37.5562), pos(127.04523, 37.55622)));
    const booth = overlay.booths[overlay.booths.length - 1]!;
    expect(booth.id).toBe('booth-002');
    expect(booth.polygon).toHaveLength(5);
    expect(booth.polygon[0]).toEqual(booth.polygon[4]);
    expect(overlayProblems(overlay)).toEqual([]);
    expect(addBoothFromRectangle(sample(), pos(127.0452, 37.5562), pos(127.0452, 37.55622)).ok).toBe(false);
  });

  it('moves a corner and keeps the ring closed', () => {
    const overlay = ok(moveBoothCorner(sample(), 'booth-001', 0, pos(127.0449, 37.5561)));
    const ring = overlay.booths[0]!.polygon;
    expect(ring[0]).toEqual([127.0449, 37.5561]);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
    expect(overlayProblems(overlay)).toEqual([]);
  });

  it('inserts and removes corners without losing the ring', () => {
    const added = ok(insertBoothCorner(sample(), 'booth-001', 0, pos(127.04502, 37.556)));
    expect(added.booths[0]!.polygon).toHaveLength(6);
    const removed = ok(removeBoothCorner(added, 'booth-001', 1));
    expect(removed.booths[0]!.polygon).toHaveLength(5);
    expect(overlayProblems(removed)).toEqual([]);
    // A triangle (4 positions with the closing point) cannot lose another corner.
    const triangle: FestivalOverlay = {
      ...sample(),
      booths: [{ ...sample().booths[0]!, polygon: [pos(127.045, 37.556), pos(127.04505, 37.556), pos(127.045, 37.55604), pos(127.045, 37.556)] }],
    };
    expect(removeBoothCorner(triangle, 'booth-001', 0).ok).toBe(false);
  });

  it('moves a whole booth and edits its properties', () => {
    const overlay = ok(moveBooth(sample(), 'booth-001', 1, 0));
    const before = sample().booths[0]!.polygon;
    const after = overlay.booths[0]!.polygon;
    expect(after[0]![0] - before[0]![0]).toBeGreaterThan(0);
    expect(after[0]![1]).toBeCloseTo(before[0]![1], 9);

    const edited = ok(setBooth(overlay, 'booth-001', { name: ' 새 이름 ', category: 'food', number: 12, review: false }));
    expect(edited.booths[0]!.name).toBe('새 이름');
    expect(edited.booths[0]!.category).toBe('food');
    expect(edited.booths[0]!.number).toBe(12);
    expect(edited.booths[0]!.review).toBe(false);
    expect(setBooth(overlay, 'booth-001', { gate_id: 'nope' }).ok).toBe(false);
  });
});

describe('picking on the map', () => {
  const screenOf = (p: Position) => ({ x: (p[0] - 127.045) * 100000, y: (p[1] - 37.556) * 100000 });

  it('picks a booth inside it, a queue line near it, and a gate point', () => {
    const overlay = sample();
    expect(festivalHitAt(overlay, screenOf, { x: 2, y: 2 })).toEqual({ kind: 'booth', id: 'booth-001' });
    expect(festivalHitAt(overlay, screenOf, { x: 15, y: 15 })).toEqual({ kind: 'queue', id: 'queue-1', segment: 0 });
    const gate = overlay.gates[1]!.position!;
    const at = screenOf(gate);
    expect(festivalHitAt(overlay, screenOf, { x: at.x + 3, y: at.y })).toEqual({ kind: 'gate', id: 'gate-b' });
    expect(festivalHitAt(overlay, screenOf, { x: 900, y: 900 })).toBeNull();
  });

  it('gives the vertices and sides of the selected thing', () => {
    const overlay = sample();
    const queue = festivalEditable(overlay, { kind: 'queue', id: 'queue-1', segment: 0 })!;
    expect(queue.ring).toBe(false);
    expect(queue.points).toHaveLength(3);
    expect(queue.sides).toHaveLength(2);
    const booth = festivalEditable(overlay, { kind: 'booth', id: 'booth-001' })!;
    expect(booth.ring).toBe(true);
    expect(booth.points).toHaveLength(4);
    expect(booth.sides).toHaveLength(4);
    expect(festivalEditable(overlay, { kind: 'queue', id: 'queue-1', segment: 5 })).toBeNull();
  });
});

describe('a new overlay', () => {
  it('starts empty and as a draft', () => {
    const overlay = newFestivalOverlay('c1');
    expect(overlay.gates).toEqual([]);
    expect(overlay.draft).toBe(true);
    expect(overlayProblems(overlay)).toEqual([]);
  });

  it('the repository\'s festival overlay reads and edits without problems', () => {
    const text = readFileSync(new URL('../../../data/campuses/hanyang-seoul-festival/festival-overlay.json', import.meta.url), 'utf8');
    const { overlay, problems } = readFestivalOverlay(text);
    expect(problems).toEqual([]);
    expect(overlay?.campus_id).toBe('hanyang-seoul-festival');
    expect(overlay?.gates.map((g) => g.color)).toEqual(['#FACC15', '#F97316', '#A855F7']);
    expect(overlay?.queues).toHaveLength(3);
    const queue = overlay!.queues[0]!;
    const moved = ok(moveQueueVertex(overlay!, queue.id, 0, 0, [127.0452, 37.5576]));
    expect(overlayProblems(moved)).toEqual([]);
    const dashed = ok(toggleSegmentType(moved, queue.id, 0));
    expect(dashed.queues.find((q) => q.id === queue.id)!.segments[0]!.type).toBe('dashed_gap');
  });
});
