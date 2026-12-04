import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFestivalCampus } from '../../hooks/useFestivalCampus.ts';
import { useFestivalOverlay } from '../../hooks/useFestivalOverlay.ts';
import { MapCanvas } from '../map/MapCanvas.tsx';
import { Empty } from '../../ui/kit.tsx';
import { screenLayout } from '../../ui/layout.ts';
import { theme as t } from '../../ui/theme.ts';
import type { FestivalStall } from '../content/types.ts';
import { drawnOverlay } from './overlay.ts';
import { stallPlaces } from './boothPlaces.ts';
import { stallNumber } from './guide.ts';

export function BoothMap({ stalls, onSelect, detail = false, showLayout = false }: {
  stalls: readonly FestivalStall[];
  onSelect: (stall: FestivalStall) => void;
  detail?: boolean;
  showLayout?: boolean;
}) {
  const campus = useFestivalCampus();
  const overlay = drawnOverlay(useFestivalOverlay());
  const { width, height } = useWindowDimensions();
  const places = useMemo(() => stallPlaces(campus, stalls).map((place) => {
    const stall = stalls.find((row) => row.nodeId === place.id)!;
    const number = stallNumber(stall);
    return { ...place, name: number === null ? stall.name : `${number}번 ${stall.name}` };
  }), [campus, stalls]);
  // Show the official layout for the unfiltered list. Search results only show matched list pins and the gate context.
  const festival = useMemo(() => overlay ? {
    overlay: showLayout ? overlay : { ...overlay, booths: [] }, selectedGateId: null, draft: overlay.draft === true,
  } : null, [overlay, showLayout]);
  if (!places.length && (detail || !festival)) return <Empty message="지도에 등록된 부스 위치가 없습니다." />;
  const center = detail ? places[0]! : campus.campus?.center ?? places[0];
  if (!center) return <Empty message="축제 지도를 불러오고 있습니다." />;

  // The measured native parent clips both the texture and the separate Android marker views.
  return <View collapsable={false} accessibilityLabel={detail ? '부스 위치 미니 지도' : '부스 배치도 미니 지도'}
    style={[styles.frame, { height: screenLayout(width, height).mapHeight }]}>
    <MapCanvas inline center={center} label="등록된 축제 부스 위치" route={null} from={null} to={null}
      places={places} graph={campus.graph} buildingId={null} level={null} position={null} flow={null} festival={festival}
      onPoint={() => undefined} onPlace={(place) => {
        const stall = stalls.find((row) => row.nodeId === place.id);
        if (stall) onSelect(stall);
      }} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: '100%', flexShrink: 0, borderRadius: t.radii.card, borderWidth: 1, borderColor: t.color.border, overflow: 'hidden', backgroundColor: t.color.sunken },
});
