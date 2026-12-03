// Test-only stand-in for @maplibre/maplibre-react-native, used by campusMap.html only.
// It draws nothing real: it keeps the latest Map props so a scenario can fire region events, and counts how often
// the map and each Marker render, so marker re-render work can be measured in a real React runtime.
import { forwardRef, useImperativeHandle, useLayoutEffect, type ReactNode } from 'react';
type Counters = { map: number; markers: number; byId: Record<string, number> };
const w = window as unknown as { __campoMap?: Record<string, any>; __campoRenders: Counters };
w.__campoRenders = { map: 0, markers: 0, byId: {} };
export function Map(p: Record<string, any> & { children?: ReactNode }) {
  w.__campoMap = p; w.__campoRenders.map++;
  return <div data-map="">{p.children}</div>;
}
export const Camera = forwardRef(function Camera(_p: Record<string, unknown>, ref) {
  useImperativeHandle(ref, () => ({ jumpTo() {}, fitBounds() {}, easeTo() {} }));
  return null;
});
export function GeoJSONSource({ children }: { children?: ReactNode }) { return <>{children}</>; }
/**
 * Native style layer stack, as @maplibre/maplibre-react-native 11 (Android MLRNLayer.insertLayer) builds it: a layer without
 * `beforeId` is added on top of the style when it mounts; with `beforeId` it waits until that layer exists and is then added
 * directly below it. Unmounting removes it. Changing `beforeId` after mount does not move it (the native layer ignores it).
 * Layer effects run in tree order, the same order the native views are added in. `window.__campoLayerOrder()` reads it.
 */
const styleLayers: string[] = [];
const layerWaiters = new globalThis.Map<string, string[]>();
function styleAdded(id: string) {
  const waiting = layerWaiters.get(id);
  if (!waiting) return;
  layerWaiters.delete(id);
  for (const below of waiting) { styleLayers.splice(styleLayers.indexOf(id), 0, below); styleAdded(below); }
}
function styleAdd(id: string, beforeId: string | undefined) {
  if (styleLayers.includes(id)) return;
  if (beforeId === undefined) { styleLayers.push(id); styleAdded(id); return; }
  if (styleLayers.includes(beforeId)) { styleLayers.splice(styleLayers.indexOf(beforeId), 0, id); styleAdded(id); return; }
  layerWaiters.set(beforeId, [...(layerWaiters.get(beforeId) ?? []), id]);
}
function styleRemove(id: string) {
  const at = styleLayers.indexOf(id);
  if (at >= 0) styleLayers.splice(at, 1);
  for (const [anchor, list] of layerWaiters) layerWaiters.set(anchor, list.filter((x) => x !== id));
}
(window as unknown as { __campoLayerOrder: () => string[] }).__campoLayerOrder = () => [...styleLayers];
export function Layer({ id, beforeId }: { id: string; beforeId?: string }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- like the native layer, a later beforeId change does not move it
  useLayoutEffect(() => { styleAdd(id, beforeId); return () => styleRemove(id); }, [id]);
  return null;
}
export function Marker({ id, children }: { id: string; children?: ReactNode }) {
  w.__campoRenders.markers++; w.__campoRenders.byId[id] = (w.__campoRenders.byId[id] ?? 0) + 1;
  return <div data-marker={id}>{children}</div>;
}
export type CameraRef = { jumpTo(o: unknown): void; fitBounds(...a: unknown[]): void; easeTo(o: unknown): void };
