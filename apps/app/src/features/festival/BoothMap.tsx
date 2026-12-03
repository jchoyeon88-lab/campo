import { useMemo } from 'react';
import { useFestivalCampus } from '../../hooks/useFestivalCampus.ts';
import { useFestivalOverlay } from '../../hooks/useFestivalOverlay.ts';
import { MapCanvas } from '../map/MapCanvas.tsx';
import { Empty } from '../../ui/kit.tsx';
import type { FestivalStall } from '../content/types.ts';
import { drawnOverlay } from './overlay.ts';
import { stallPlaces } from './boothPlaces.ts';
/**
 * 축제 탭의 부스 배치도. 일반 지도(useCampusData, hanyang-seoul)가 아니라 축제 전용 지도(hanyang-seoul-festival)를 쓴다.
 * 축제 기간에만 쓰는 부스·게이트 지점을 일반 지도에 섞지 않으려고, 서버에 축제 지도가 있으면 그것을, 없으면 앱 번들을 쓴다.
 * 게이트 색·대기열 줄·부스 블록(festival-overlay.json)도 이 지도 위에 함께 그린다(전체 보기라 모두 선명).
 */
export function BoothMap({ stalls, onSelect }: { stalls: readonly FestivalStall[]; onSelect: (stall: FestivalStall) => void }) {
  const campus = useFestivalCampus();
  const overlay = drawnOverlay(useFestivalOverlay());
  const festival = useMemo(() => (overlay ? { overlay, selectedGateId: null, draft: overlay.draft === true } : null), [overlay]);
  const places = stallPlaces(campus, stalls);
  if (!places.length && !festival) return <Empty message="지도에 표시할 부스 위치가 아직 없습니다." />;
  return <MapCanvas center={campus.campus?.center ?? { lat: 37.5572, lng: 127.045 }} label="등록된 축제 부스 위치" route={null} from={null} to={null} places={places} graph={campus.graph} buildingId={null} level={null} position={null} flow={null} festival={festival} onPoint={() => undefined} onPlace={(place) => {
    const stall = stalls.find((row) => row.nodeId === place.id); if (stall) onSelect(stall);
  }} />;
}
