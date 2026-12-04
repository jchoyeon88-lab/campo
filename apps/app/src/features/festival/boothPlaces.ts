// 축제 부스 지도에 찍을 지점. 지도의 지점 목록에서 부스가 가리키는 nodeId를 골라 낸다.
// 부스 위치는 축제 전용 지도(hanyang-seoul-festival)의 지점이므로, 부르는 쪽은 useFestivalCampus()의 값을 넘긴다.
import type { CampusData, CampusPlace } from '../../contracts.ts';
import type { FestivalStall } from '../content/types.ts';

export function stallPlaces(campus: Pick<CampusData, 'places'> & Partial<Pick<CampusData, 'graph'>>, stalls: readonly FestivalStall[]): CampusPlace[] {
  const ids = new Set(stalls.map((stall) => stall.nodeId).filter((id): id is string => typeof id === 'string' && id !== ''));
  if (ids.size === 0) return [];
  const places = campus.places.filter((place) => ids.delete(place.id));
  // Some registered route nodes have no label in the general place index.
  for (const id of ids) {
    const node = campus.graph?.nodes.get(id);
    if (!node) continue;
    places.push({
      id, name: node.properties.name ?? '', nodeType: node.properties.node_type,
      buildingId: node.properties.building_id, level: node.properties.level,
      lng: node.geometry.coordinates[0], lat: node.geometry.coordinates[1],
    });
  }
  return places;
}
