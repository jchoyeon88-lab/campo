// Test-only page: the real CampusMap over the fake MapLibre style stack (maplibre.tsx), driven through the props that mount
// and unmount layers on a phone (a route, a building's floors and back, the festival toggle, building highlight, guidance).
// `window.__campoLayerOrder()` is the resulting native draw order (bottom → top). Not a rendering test: no tiles or GPU.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { FestivalOverlay } from '@campo/core';
import type { BundledCampus } from '../../src/campus/types.ts';
import type { CampusRouteView } from '../../src/contracts.ts';
import { loadBundledCampus } from '../../src/campus/loadBundledCampus.ts';
import { CampusMap } from '../../src/features/map/CampusMap.tsx';
import fixture from '../../src/features/map/indoorFixture.json';
const runtime = loadBundledCampus(fixture as BundledCampus);
const ROUTE = { polyline: [{ lng: 127.0003, lat: 37.0002 }, { lng: 127.0008, lat: 37.0006 }], nodeIds: [] } as unknown as CampusRouteView;
const OVERLAY: FestivalOverlay = {
  format: 'campo-festival-overlay/1', campus_id: 'test',
  gates: [{ id: 'gate-a', label: 'GATE A', zone: '한양존', color: '#FACC15', node_id: null, position: [127.0005, 37.0004] }],
  queues: [{ id: 'queue-a', gate_id: 'gate-a', color: '#FACC15', segments: [{ type: 'line', coordinates: [[127.0002, 37.0004], [127.0005, 37.0004]] }] }],
  booths: [{ id: 'booth-1', polygon: [[127.0004, 37.0003], [127.0005, 37.0003], [127.0005, 37.00035], [127.0004, 37.00035], [127.0004, 37.0003]] }],
};
type State = { buildingId: string | null; route: boolean; festival: boolean; highlight: boolean; step: boolean; picked: string | null };
const w = window as unknown as { __campoSet: (next: Partial<State>) => void; __campoState: State };
function Page() {
  const [state, setState] = useState<State>({ buildingId: null, route: false, festival: false, highlight: false, step: false, picked: null });
  w.__campoSet = (next) => setState((prev) => ({ ...prev, ...next }));
  w.__campoState = state;
  const coords: [number, number][] = [[127.0003, 37.0002], [127.0008, 37.0006]];
  return <div style={{ width: 390, height: 700, display: 'flex' }}>
    <CampusMap center={{ lat: 37.0005, lng: 127.00065 }} label="레이어 순서 검사" route={state.route ? ROUTE : null} from={null} to={null} places={[]} graph={runtime.graph}
      buildingId={state.buildingId} level={state.buildingId ? 4 : null} position={null} flow={null} onPoint={() => {}} onPlace={() => {}}
      highlightBuildings={state.highlight} mappedBuildingIds={['bldg_A']} pickedBuildingId={state.picked} onBuildingPress={() => {}}
      highlight={state.route && state.step ? { key: 'h', coordinates: coords } : null}
      stepFocus={state.step ? { key: 's', coordinates: coords } : null}
      festival={state.festival ? { overlay: OVERLAY, selectedGateId: null, draft: false } : null} />
  </div>;
}
createRoot(document.getElementById('root')!).render(<Page />);
