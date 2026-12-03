// 어느 캠퍼스 지도 위의 목적지인가. 축제 탭에서 시작한 부스·게이트·동선 길찾기와 축제 부스 지도만 축제 전용 지도
// (FESTIVAL_CAMPUS_ID)를 쓰고, 일반 지도·길찾기 탭은 언제나 기본 지도(CAMPUS_ID)를 쓴다.
import { CAMPUS_ID, FESTIVAL_CAMPUS_ID } from './remote.ts';

/** 'base' = 일반 지도(hanyang-seoul), 'festival' = 축제 탭 전용 지도(hanyang-seoul-festival). */
export type CampusScope = 'base' | 'festival';

/** 그 범위가 쓰는 캠퍼스 id(서버 campus_map_files의 campus_id·앱 번들 파일 이름과 같다). */
export function campusIdOf(scope: CampusScope): string {
  return scope === 'festival' ? FESTIVAL_CAMPUS_ID : CAMPUS_ID;
}

/**
 * 목적지가 어느 지도 위의 지점인가. Destination.campus가 'festival'일 때만 축제 지도이고,
 * 없거나 'base'면 기본 지도다(앱 상태의 목적지는 축제 탭에서 만든 것만 campus를 갖는다).
 */
export function campusScopeOf(destination: { campus?: CampusScope } | null): CampusScope {
  return destination?.campus === 'festival' ? 'festival' : 'base';
}
