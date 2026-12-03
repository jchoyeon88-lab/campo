import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { festivalEditGeoJSON, festivalGeoJSON, festivalLayers, FESTIVAL_EDIT_SOURCE, FESTIVAL_SOURCE } from '../src/map/festivalLayers.ts';
import { readFestivalOverlay } from '../src/model/festival.ts';

const real = readFestivalOverlay(readFileSync(new URL('../../../data/campuses/hanyang-seoul-festival/festival-overlay.json', import.meta.url), 'utf8')).overlay!;

describe('festival map layers', () => {
  it('are a valid MapLibre style fragment (zoom expressions included)', () => {
    const style = {
      version: 8 as const,
      sources: {
        [FESTIVAL_SOURCE]: { type: 'geojson' as const, data: festivalGeoJSON(real) },
        [FESTIVAL_EDIT_SOURCE]: { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } },
      },
      layers: festivalLayers(37.5572),
    };
    const errors = validateStyleMin(style as never);
    expect(errors.map((e) => e.message)).toEqual([]);
  });

  it('draws nothing while the toggle is off, and the overlay features when it is on', () => {
    expect(festivalGeoJSON(null).features).toEqual([]);
    const features = festivalGeoJSON(real).features;
    const layers = new Set(features.map((f) => (f.properties as { layer?: string } | null)?.layer));
    expect(layers).toContain('festival-gate');
    expect(layers).toContain('festival-queue-line');
    expect(layers).toContain('festival-gate');
  });

  it('shows the vertices and sides of the selected queue segment', () => {
    const selection = { kind: 'queue' as const, id: real.queues[0]!.id, segment: 0 };
    const features = festivalEditGeoJSON(real, selection).features;
    const roles = features.map((f) => (f.properties as { role?: string }).role);
    expect(roles).toContain('vertex');
    expect(roles).toContain('side');
    expect(roles.filter((r) => r === 'vertex')).toHaveLength(real.queues[0]!.segments[0]!.coordinates.length);
    expect(festivalEditGeoJSON(real, null).features).toEqual([]);
    // A dragged point is drawn where it is pulled.
    const dragged = festivalEditGeoJSON(real, selection, [[127.0452, 37.5577]]);
    expect(dragged.features.filter((f) => (f.properties as { role?: string }).role === 'vertex')).toHaveLength(1);
  });
});
