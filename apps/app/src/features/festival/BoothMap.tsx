import { useFestivalCampus } from '../../hooks/useFestivalCampus.ts';
import { MapCanvas } from '../map/MapCanvas.tsx';
import { Empty } from '../../ui/kit.tsx';
import type { FestivalStall } from '../content/types.ts';
import { stallPlaces } from './boothPlaces.ts';
/**
 * 축제 탭의 부스 배치도. 일반 지도(useCampusData, hanyang-seoul)가 아니라 축제 전용 지도(hanyang-seoul-festival)를 쓴다.
 * 축제 기간에만 쓰는 부스·게이트 지점을 일반 지도에 섞지 않으려고, 서버에 축제 지도가 있으면 그것을, 없으면 앱 번들을 쓴다.
 */
export function BoothMap({ stalls, onSelect }: { stalls: readonly FestivalStall[]; onSelect: (stall: FestivalStall) => void }) {
  const campus = useFestivalCampus();
  const places = stallPlaces(campus, stalls);
  if (!places.length) return <Empty message="지도에 표시할 부스 위치가 아직 없습니다." />;
  return <MapCanvas center={campus.campus?.center ?? { lat: 37.5572, lng: 127.045 }} label="등록된 축제 부스 위치" route={null} from={null} to={null} places={places} graph={campus.graph} buildingId={null} level={null} position={null} flow={null} onPoint={() => undefined} onPlace={(place) => {
    const stall = stalls.find((row) => row.nodeId === place.id); if (stall) onSelect(stall);
  }} />;
}
