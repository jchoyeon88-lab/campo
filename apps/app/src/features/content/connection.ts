import { createReadOnlySource, type ReadConfig } from './remote.ts';
import { createPhotoReader } from './photos.ts';
import { FESTIVAL_CAMPUS_ID, createCampusMapReader, type CampusMapReader } from '../../campus/remote.ts';
import type { ContentSource } from './types.ts';
import type { PhotoCatalog } from '../../contracts.ts';
export interface AppConnection {
  source: ContentSource | null;
  readPhotos: (() => Promise<PhotoCatalog>) | null;
  /** 서버 캠퍼스 지도(campus_map_files, campus_id = hanyang-seoul). 연결 정보가 없거나 잘못됐으면 null(앱 번들 지도). */
  readCampus: CampusMapReader | null;
  /** 축제 탭 전용 서버 지도(campus_map_files, campus_id = hanyang-seoul-festival). 없으면 축제도 앱 번들 지도를 쓴다. */
  readCampusFestival: CampusMapReader | null;
  notice: string | null;
}
export function connectionFromValues(url?: string, publicKey?: string, fetcher: typeof fetch = fetch): AppConnection {
  if (!url || !publicKey) return { source: null, readPhotos: null, readCampus: null, readCampusFestival: null, notice: '서버에 연결할 수 없어 예시 정보를 표시합니다.' };
  try {
    const config: ReadConfig = { url, publicKey };
    return {
      source: createReadOnlySource(config, fetcher),
      readPhotos: createPhotoReader(config, fetcher),
      readCampus: createCampusMapReader(config, fetcher),
      readCampusFestival: createCampusMapReader(config, fetcher, FESTIVAL_CAMPUS_ID),
      notice: null,
    };
  } catch {
    return { source: null, readPhotos: null, readCampus: null, readCampusFestival: null, notice: '서버에 연결할 수 없어 예시 정보를 표시합니다.' };
  }
}
