import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_PHOTO_CATALOG, type PhotoCatalog } from '../../contracts.ts';
import { loadWithDemoFallback } from './remote.ts';
import { APP_CONNECTION } from './configured.ts';
import type { AppConnection } from './connection.ts';
import type { ContentData, FestivalBoothEntry } from './types.ts';
import { publishedContent } from './published.ts';
export interface AppContentState {
  status: 'loading' | 'ready'; data: ContentData | null; mode: 'demo' | 'live'; notice: string | null;
  catalog: PhotoCatalog; photoNotice: string;
}
/** 부스 날짜별 정보를 콘텐츠에 붙인다(공개된 축제의 줄만). 콘텐츠가 아직 없으면 그대로 둔다. */
export function withBoothEntries(data: ContentData | null, entries: FestivalBoothEntry[]): ContentData | null {
  if (!data) return data;
  return publishedContent({ ...data, boothEntries: entries });
}
export function useAppContent(connection: AppConnection = APP_CONNECTION) {
  const [state, setState] = useState<AppContentState>({ status: 'loading', data: null, mode: 'demo', notice: null, catalog: EMPTY_PHOTO_CATALOG, photoNotice: '사진 데이터를 확인하고 있습니다.' });
  const [generation, setGeneration] = useState(0);
  const [reloading, setReloading] = useState(false);
  const reloadPending = useRef(false);
  const reload = useCallback(() => {
    if (reloadPending.current) return;
    reloadPending.current = true;
    setReloading(true);
    setGeneration((value) => value + 1);
  }, []);
  useEffect(() => {
    let alive = true;
    // Retrying cannot relabel old demo data as server data. Content and photos fail independently.
    // 부스 날짜별 정보는 콘텐츠와 따로 읽고, 실패하면 빈 목록이다(부스 시트는 이름·위치만 보인다).
    const boothEntries = connection.readBoothEntries ? connection.readBoothEntries().catch((): FestivalBoothEntry[] => []) : Promise.resolve<FestivalBoothEntry[]>([]);
    void loadWithDemoFallback(connection.source).then(async (snapshot) => {
      if (!alive) return;
      setState((old) => ({ ...old, status: 'ready', data: snapshot.data, mode: snapshot.mode, notice: connection.notice ?? snapshot.notice }));
      reloadPending.current = false;
      setReloading(false);
      const entries = snapshot.mode === 'live' ? await boothEntries : [];
      if (alive && entries.length > 0) setState((old) => ({ ...old, data: withBoothEntries(old.data, entries) }));
    });
    if (!connection.readPhotos) {
      setState((old) => ({ ...old, catalog: EMPTY_PHOTO_CATALOG, photoNotice: '사진 공개 읽기 연결 정보가 없습니다.' }));
    } else {
      void connection.readPhotos().then((catalog) => {
        if (alive) setState((old) => ({ ...old, catalog, photoNotice: catalog.size ? `서버 공개 사진 ${catalog.size}장을 읽었습니다. 경로 지점에 연결된 사진을 표시합니다.` : '서버에 공개된 한양대 사진이 없습니다.' }));
      }, () => {
        if (alive) setState((old) => ({ ...old, catalog: EMPTY_PHOTO_CATALOG, photoNotice: '사진 서버에 연결하지 못했습니다. 사진 없이 지도와 문구로 안내합니다.' }));
      });
    }
    return () => { alive = false; };
  }, [connection, generation]);
  return { ...state, reload, reloading };
}
