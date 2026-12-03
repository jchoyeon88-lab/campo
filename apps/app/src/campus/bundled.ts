// 앱에 번들된 캠퍼스(assets/campus.generated.json, assets/campus-festival.generated.json)를 읽는 유일한 곳.
// 이 파일만 생성된 JSON을 import하므로, 테스트는 이 모듈을 거치지 않고 loadBundledCampus에 직접 번들을 넘긴다.
// 두 파일은 scripts/bundle-campus.mjs가 함께 만든다(커밋하지 않는다).
import bundle from '../../assets/campus.generated.json';
import festivalBundle from '../../assets/campus-festival.generated.json';
import type { BundledCampus } from './types.ts';

/** 일반 지도(hanyang-seoul): 지도·길찾기 탭. */
export const bundledCampus = bundle as unknown as BundledCampus;
/** 축제 탭 전용 지도(hanyang-seoul-festival): 축제 부스 지도와 축제에서 시작한 길찾기. */
export const bundledFestivalCampus = festivalBundle as unknown as BundledCampus;
