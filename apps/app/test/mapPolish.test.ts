import { describe, expect, it } from 'vitest';
import type { CampusPlace } from '../src/contracts.ts';
import { placeDescriptions, routeProblem } from '../src/features/map/model.ts';
import { favoritesStorage } from '../src/state/favoritesStorage.ts';
import { appReducer, INITIAL_STATE, placeDestination, resolveDestination } from '../src/state/model.ts';

const entrance: CampusPlace = { id: 'n_entrance_a', name: '제1공학관 출입구', nodeType: 'entrance', buildingId: 'bldg_a', level: 3, lng: 127.0461, lat: 37.55584 };
const second = { ...entrance, id: 'n_entrance_b', lat: 37.55563 };

describe('map UI messages and favorite identities', () => {
  it('replaces engine node IDs with the chosen place name or a safe fallback', () => {
    const raw = '"n_out_123"에서 "n_OSMw187181264_4_restroom_0blfes"까지 가는 길이 없습니다.';
    expect(routeProblem(raw, { ...entrance, name: '화장실' })).toContain('“화장실”');
    expect(routeProblem(raw, { ...entrance, name: 'n_OSMw187181264_4_restroom_0blfes' })).toBe('선택한 목적지까지 연결된 경로를 찾을 수 없습니다. 출발지나 이동 방식을 바꿔 주세요.');
    expect(routeProblem('걷는 길이 없는 위치입니다. 캠퍼스 안에서 다시 골라 주세요.', entrance)).toContain('근처에 연결할 보행로가 없습니다');
    expect(routeProblem('지점 "n_old"를 찾을 수 없습니다.', entrance)).not.toContain('n_old');
  });

  it('distinguishes same-floor entrances by their mapped position', () => {
    const detail = placeDescriptions([entrance, second], [{ id: 'bldg_a', name: '제1공학관', levels: [3] }]);
    expect(detail(entrance)).toBe('제1공학관 · 3층 · 같은 층의 북쪽 위치');
    expect(detail(second)).toBe('제1공학관 · 3층 · 같은 층의 남쪽 위치');
    expect(placeDescriptions([entrance], [])(entrance)).toBe('3층');
    const unknown = { ...entrance, level: null };
    const unknownSecond = { ...second, level: null };
    expect(placeDescriptions([unknown, unknownSecond], [{ id: 'bldg_a', name: '제1공학관', levels: [] }])(unknown)).toBe('제1공학관');
  });

  it('toggles one favorite per key and keeps base and festival identities separate', () => {
    const place = placeDestination(entrance);
    const festival = placeDestination(entrance, 'festival', '제1공학관 · 3층');
    expect(festival.campus).toBe('festival');
    expect(festival.key).not.toBe(place.key);
    const added = appReducer(INITIAL_STATE, { type: 'favorite', destination: place });
    const both = appReducer(added, { type: 'favorite', destination: festival });
    expect(appReducer(both, { type: 'favorite', destination: place }).favorites).toEqual([festival]);
    expect(resolveDestination(null, festival)).toMatchObject({ kind: 'search', query: entrance.name });
  });
});

describe('favorite storage snapshots', () => {
  it('restores additions and removals through a new storage instance', async () => {
    const files = new Map<number, string>();
    const open = () => favoritesStorage(async i => files.get(i) ?? null, async (i, data) => { files.set(i, data); });
    const first = open();
    expect(await first.read()).toEqual([]);
    await first.write([placeDestination(entrance), placeDestination(second, 'festival')]);
    const secondLaunch = open();
    expect(await secondLaunch.read()).toHaveLength(2);
    await secondLaunch.write([]);
    expect(await open().read()).toEqual([]);
  });

  it('returns the preceding completed snapshot after a corrupt write and deduplicates saved rows', async () => {
    const place = placeDestination(entrance);
    const disk = [JSON.stringify({ revision: 2, items: [place, place, { key: 'bad' }] }), '{"revision":3,'];
    const storage = favoritesStorage(async index => disk[index] ?? null, async (index, data) => { disk[index] = data; });
    expect(await storage.read()).toEqual([place]);
    await storage.write([]);
    expect(await storage.read()).toEqual([]);
  });
});
