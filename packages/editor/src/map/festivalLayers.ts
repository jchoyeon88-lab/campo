// 축제 오버레이를 지도에 그리는 자료(GeoJSON)와 레이어. 표시 전용이라 편집 엔진의 지도와 섞이지 않는다.
// 오버레이가 꺼져 있으면 빈 FeatureCollection을 넣어 아무것도 그리지 않는다(레이어는 한 번만 만든다).
import type { FeatureCollection } from 'geojson';
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import { closeBoothRing, overlayToFeatures, type FestivalOverlay, type Position } from '@campo/core';
import { festivalEditable, type FestivalSelection } from '../model/festival.ts';

export const FESTIVAL_SOURCE = 'campo-festival';
export const FESTIVAL_EDIT_SOURCE = 'campo-festival-edit';

/** 위도 lat에서 1 m가 화면에서 차지하는 픽셀 수(줌에 따라 달라진다). */
const metersPerPixel = (lat: number, zoom: number) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

/**
 * 미터 값을 화면 픽셀로 그리는 줌 보간식: 1 m의 픽셀 수를 줌마다 적어 두고, 지점마다 그 값을 식에 넣는다.
 * (`zoom`은 속성의 최상위 interpolate에만 쓸 수 있어서, 곱셈을 보간 안쪽 지점 값으로 옮긴다.)
 */
function zoomInterpolate(lat: number, valueAt: (pixelsPerMeter: number) => ExpressionSpecification): ExpressionSpecification {
  const stops = [12, 14, 16, 18, 20, 22].flatMap((zoom) => [zoom, valueAt(1 / metersPerPixel(lat, zoom))]);
  return ['interpolate', ['exponential', 2], ['zoom'], ...stops];
}

/** 지도에 그릴 오버레이 Feature. `overlay`가 null이면 빈 모음(토글이 꺼진 상태). */
export function festivalGeoJSON(overlay: FestivalOverlay | null): FeatureCollection {
  if (!overlay) return { type: 'FeatureCollection', features: [] };
  const collection = overlayToFeatures(overlay);
  return {
    type: 'FeatureCollection',
    features: collection.features.map((f) => ({
      type: 'Feature',
      id: f.id,
      geometry: f.geometry,
      properties: f.properties as unknown as Record<string, unknown>,
    })) as FeatureCollection['features'],
  };
}

/**
 * 고른 것의 꼭짓점(끌기 손잡이)과 변(우클릭으로 꼭짓점 더하기), 고른 선 강조.
 * `points`를 주면 그 자리로 그린다(끄는 동안의 미리보기).
 */
export function festivalEditGeoJSON(overlay: FestivalOverlay | null, selection: FestivalSelection, points?: readonly Position[]): FeatureCollection {
  if (!overlay || !selection) return { type: 'FeatureCollection', features: [] };
  // 부스 여러 개: 손잡이 없이 고른 블록들만 굵게 강조한다(함께 끌고 돌린다).
  if (selection.kind === 'booths') {
    const ids = new Set(selection.ids);
    return {
      type: 'FeatureCollection',
      features: overlay.booths.filter((b) => ids.has(b.id) && b.polygon.length >= 4).map((b) => ({
        type: 'Feature' as const,
        geometry: { type: 'Polygon' as const, coordinates: [closeBoothRing(b.polygon)] },
        properties: { role: 'highlight', color: b.color ?? '#1e2933' },
      })),
    };
  }
  const computed = festivalEditable(overlay, selection);
  if (!computed) return { type: 'FeatureCollection', features: [] };
  const editable = points === undefined ? computed : {
    ...computed,
    points: points as Position[],
    sides: computed.ring
      ? points.map((a, i) => [a, points[(i + 1) % points.length]!] as [Position, Position])
      : points.slice(0, -1).map((a, i) => [a, points[i + 1]!] as [Position, Position]),
  };
  const features: FeatureCollection['features'] = [];
  // 고른 선/블록을 굵게 한 번 더 그린다.
  if (editable.kind === 'queue') {
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: editable.points },
      properties: { role: 'highlight', color: editable.color },
    });
  } else {
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [closeBoothRing(editable.points)] },
      properties: { role: 'highlight', color: editable.color },
    });
  }
  for (const [a, b] of editable.sides) {
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [a, b] },
      properties: { role: 'side', color: editable.color },
    });
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] },
      properties: { role: 'mid', color: editable.color },
    });
  }
  editable.points.forEach((p: Position, index) => {
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: { role: 'vertex', index, color: editable.color } });
  });
  return { type: 'FeatureCollection', features };
}

/** 오버레이·고르기 레이어. 색은 Feature의 속성(게이트 색·부스 색)을 쓴다. */
export function festivalLayers(lat: number): LayerSpecification[] {
  return [
    // 부스 블록: 반투명 채움 + 테두리. 확인이 필요한 초안(review)은 더 옅게.
    {
      id: 'campo-festival-booth', type: 'fill', source: FESTIVAL_SOURCE, filter: ['==', ['get', 'layer'], 'festival-booth'],
      paint: { 'fill-color': ['get', 'color'] as never, 'fill-opacity': ['case', ['==', ['get', 'review'], true], 0.28, 0.45] as never },
    },
    {
      id: 'campo-festival-booth-line', type: 'line', source: FESTIVAL_SOURCE, filter: ['==', ['get', 'layer'], 'festival-booth'],
      layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'] as never, 'line-width': 1.5 },
    },
    // 대기열 실선 띠(폭은 미터 → 화면 픽셀).
    {
      id: 'campo-festival-queue-line', type: 'line', source: FESTIVAL_SOURCE, filter: ['==', ['get', 'layer'], 'festival-queue-line'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'] as never, 'line-width': zoomInterpolate(lat, (px) => ['*', ['get', 'width_m'], px]) as never, 'line-opacity': 0.85 },
    },
    // 끊긴 곳: 점선으로 잇는다(굵기는 화면 픽셀이라 줌과 함께 굵어지지 않는다; 미터 폭을 화면에서 정확히 맞추는 것은 Phase 3의 앱 지도 몫).
    {
      id: 'campo-festival-queue-gap', type: 'line', source: FESTIVAL_SOURCE, filter: ['==', ['get', 'layer'], 'festival-queue-gap'],
      layout: { 'line-cap': 'butt' },
      paint: { 'line-color': ['get', 'color'] as never, 'line-width': 2.5, 'line-dasharray': [2, 1.6] },
    },
    // 끊긴 곳의 점.
    {
      id: 'campo-festival-queue-dot', type: 'circle', source: FESTIVAL_SOURCE, filter: ['==', ['get', 'layer'], 'festival-queue-dot'],
      paint: {
        'circle-color': ['get', 'color'] as never,
        'circle-radius': zoomInterpolate(lat, (px) => ['max', 2, ['*', ['get', 'dot_radius_m'], px]]) as never,
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1,
      },
    },
    // 게이트 자리.
    {
      id: 'campo-festival-gate', type: 'circle', source: FESTIVAL_SOURCE, filter: ['==', ['get', 'layer'], 'festival-gate'],
      paint: {
        'circle-color': ['get', 'color'] as never, 'circle-radius': 9, 'circle-opacity': 0.9,
        'circle-stroke-color': '#1e2933', 'circle-stroke-width': 2,
      },
    },
    // 고른 것의 강조·손잡이.
    {
      id: 'campo-festival-edit-hl', type: 'line', source: FESTIVAL_EDIT_SOURCE, filter: ['==', ['get', 'role'], 'highlight'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.55 },
    },
    {
      id: 'campo-festival-edit-side', type: 'line', source: FESTIVAL_EDIT_SOURCE, filter: ['==', ['get', 'role'], 'side'],
      layout: { 'line-cap': 'round' }, paint: { 'line-color': '#1e2933', 'line-width': 1.5, 'line-opacity': 0.7 },
    },
    {
      id: 'campo-festival-edit-mid', type: 'circle', source: FESTIVAL_EDIT_SOURCE, filter: ['==', ['get', 'role'], 'mid'],
      paint: { 'circle-radius': 3, 'circle-color': '#ffffff', 'circle-stroke-color': '#1e2933', 'circle-stroke-width': 1 },
    },
    {
      id: 'campo-festival-edit-vertex', type: 'circle', source: FESTIVAL_EDIT_SOURCE, filter: ['==', ['get', 'role'], 'vertex'],
      paint: {
        'circle-radius': 5.5, 'circle-color': '#ffffff', 'circle-stroke-color': '#1e2933', 'circle-stroke-width': 2,
      },
    },
  ];
}
