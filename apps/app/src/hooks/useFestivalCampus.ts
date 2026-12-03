// useFestivalCampus: 축제 탭 전용 지도(hanyang-seoul-festival)를 화면이 쓸 값으로 돌려준다.
// 서버(Supabase campus_map_files)에 축제 지도가 있으면 그것을, 없으면 앱에 번들된 축제 지도를 쓴다.
// 일반 지도·길찾기 탭은 useCampusData(hanyang-seoul)를 그대로 쓴다(이 훅을 쓰지 않는다).
// 서버 지도는 통째로 쓴다(건물·층 L*.geojson을 앱 번들과 섞지 않는다). 읽을 수 없을 때만 통째로 앱 번들이다.
import { useCallback, useMemo } from 'react';
import { bundledFestivalCampus } from '../campus/bundled.ts';
import { festivalCampusDataWithFallback } from '../campus/remote.ts';
import type { CampusDataApi } from '../contracts.ts';
import { bundleKeyOf } from './memoKeys.ts';
import { refreshFestivalCampusBundle, useFestivalCampusBundle } from './useCampusBundle.ts';

export function useFestivalCampus(): CampusDataApi {
  const remote = useFestivalCampusBundle();
  // 내용이 같으면 다시 읽지 않는다(서버 지도가 앱 번들과 같을 때도 키가 같다).
  const key = `${bundleKeyOf(remote?.bundle ?? bundledFestivalCampus)}|${remote?.message ?? ''}`;
  // 서버에 축제 지도가 아직 없는 것은 정상(앱 번들을 씀)이라 그 안내를 달지 않는다(festivalCampusDataWithFallback).
  const data = useMemo(
    () => festivalCampusDataWithFallback(remote, bundledFestivalCampus),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  // 다시 읽기: 축제 지도도 서버에서 다시 받는다(관리자 웹에서 축제 지도를 저장한 뒤).
  const reload = useCallback(() => { void refreshFestivalCampusBundle(); }, []);
  return useMemo(() => ({ ...data, reload }), [data, reload]);
}
