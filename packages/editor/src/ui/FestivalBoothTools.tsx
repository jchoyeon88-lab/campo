// 축제 패널의 부스 도구들: 고른 부스(하나·여러 개)의 회전·크기·정렬·마그넷, 축제 장소(메인 무대 등),
// 장소 이름(한마당·학생회관 앞…)으로 자리를 찾아 배치표 사진의 블록을 그 둘레에 자동으로 놓기.
import { useEffect, useRef, useState } from 'react';
import { BOOTH_ALIGN_GAP_M, detectBlocks, placeBlocksAt, suggestBlockColors, type FestivalOverlay, type Position } from '@campo/core';
import type { FestivalManager } from '../app/useFestival.ts';
import { findLocationSpot, groupRect, nearestWallAngle, type LocationCandidate } from '../model/festivalBooths.ts';

/** 지도에서 한 점을 찍어 받기(Workspace가 지도 클릭을 이 콜백으로 돌린다). */
export type PickMap = (purpose: string, onPick: (at: Position) => void) => void;

const num = (v: string): number | null => {
  const n = Number(v.replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) ? n : null;
};

/** 고른 부스(하나 또는 여러 개)의 회전·크기·정렬. */
export function BoothGroupTools({ manager, overlay }: { manager: FestivalManager; overlay: FestivalOverlay }) {
  const ids = manager.boothIds;
  const rect = groupRect(overlay, ids);
  const [angle, setAngle] = useState('');
  const [width, setWidth] = useState('');
  const [depth, setDepth] = useState('');
  const [gap, setGap] = useState(String(BOOTH_ALIGN_GAP_M));
  const key = `${ids.join(',')}|${rect ? `${rect.widthM.toFixed(2)},${rect.depthM.toFixed(2)},${rect.angleDeg.toFixed(1)}` : ''}`;
  useEffect(() => {
    setAngle(rect ? String(Math.round(rect.angleDeg * 10) / 10) : '');
    setWidth(rect ? String(Math.round(rect.widthM * 100) / 100) : '');
    setDepth(rect ? String(Math.round(rect.depthM * 100) / 100) : '');
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (ids.length === 0) return null;
  const many = ids.length > 1;
  return (
    <div className="festival-editor festival-tools">
      <h3>{many ? `부스 ${ids.length}개 함께` : '부스 모양'}</h3>
      <p className="festival-hint">
        {many ? '고른 부스 중 하나를 끌면 함께 움직입니다. ' : '부스 안을 끌어 옮깁니다. '}
        Shift+클릭으로 더하거나 빼고, Shift+끌기로 상자 안 부스를 고릅니다(Ctrl/⌘를 함께 누르면 더하기). 끄는 동안 Alt를 누르면 마그넷이 잠시 꺼집니다.
      </p>
      <div className="festival-row">
        <label className="festival-field">
          회전(°, 동쪽 0 · 시계 반대 +)
          <input value={angle} onChange={(e) => setAngle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { const v = num(angle); if (v !== null) manager.setBoothsAngle(v); } }} />
        </label>
        <button type="button" onClick={() => { const v = num(angle); if (v !== null) manager.setBoothsAngle(v); }}>각도 맞추기</button>
      </div>
      <div className="festival-move">
        <button type="button" onClick={() => manager.rotateBoothsBy(15)} title={many ? '묶음 가운데를 중심으로' : '제자리에서'}>⟲ 15°</button>
        <button type="button" onClick={() => manager.rotateBoothsBy(1)}>⟲ 1°</button>
        <button type="button" onClick={() => manager.rotateBoothsBy(-1)}>⟳ 1°</button>
        <button type="button" onClick={() => manager.rotateBoothsBy(-15)}>⟳ 15°</button>
        <button type="button" onClick={manager.snapBoothsAngle} title="이웃 부스·건물 벽 방향과 4° 안이면 그 방향에 맞춥니다">이웃 방향에 맞추기</button>
      </div>
      <div className="festival-row">
        <label className="festival-field">
          가로(m)
          <input value={width} onChange={(e) => setWidth(e.target.value)} />
        </label>
        <label className="festival-field">
          세로(m)
          <input value={depth} onChange={(e) => setDepth(e.target.value)} />
        </label>
        <button type="button" onClick={() => manager.resizeBooths(num(width), num(depth))}>크기 바꾸기</button>
      </div>
      {many && (
        <div className="festival-row">
          <label className="festival-field">
            정렬 간격(m)
            <input value={gap} onChange={(e) => setGap(e.target.value)} />
          </label>
          <button type="button" className="festival-primary" onClick={() => { const v = num(gap); if (v !== null) manager.alignBooths(v); }} title="퍼진 방향으로 한 줄로 세우고 같은 간격·같은 각도로 맞춥니다">
            자동 정렬
          </button>
        </div>
      )}
      {many && <button type="button" className="danger" onClick={manager.deleteBooths}>고른 부스 {ids.length}개 지우기</button>}
    </div>
  );
}

/** 축제 장소(메인 무대 등): 앱 축제 탭의 무대 길찾기가 이 이름·별칭으로 자리를 찾는다. */
export function FestivalPlaces({ manager, overlay, pickMap, picking }: { manager: FestivalManager; overlay: FestivalOverlay; pickMap: PickMap; picking: string | null }) {
  const [label, setLabel] = useState('');
  const places = overlay.places ?? [];
  return (
    <div className="festival-places">
      <p className="festival-hint">앱 축제 탭의 공연 무대(예: 메인 무대(노천극장)) 길찾기는 이 이름·별칭으로 자리를 찾고, 그 자리에서 가장 가까운 길 지점으로 안내합니다.</p>
      <ul className="festival-list">
        {places.map((place) => (
          <li key={place.id} className="festival-place">
            <PlaceName value={place.label} onCommit={(v) => manager.updatePlace(place.id, { label: v })} />
            <PlaceName value={(place.aliases ?? []).join(', ')} placeholder="별칭(쉼표로): 노천극장, 메인무대" onCommit={(v) => manager.updatePlace(place.id, { aliases: v.split(',') })} />
            <span className="row-sub">{place.position ? `${place.position[0].toFixed(6)}, ${place.position[1].toFixed(6)}` : '자리 없음'}{place.node_id ? ` · ${place.node_id}` : ''}</span>
            <div className="festival-move">
              <button type="button" className={picking === `place:${place.id}` ? 'on' : ''} onClick={() => pickMap(`place:${place.id}`, (at) => manager.updatePlace(place.id, { position: at }))}>
                {picking === `place:${place.id}` ? '지도에서 누르는 중…' : '지도에서 자리 찍기'}
              </button>
              <button type="button" className="danger" onClick={() => manager.deletePlace(place.id)}>지우기</button>
            </div>
          </li>
        ))}
        {places.length === 0 && <li className="empty">축제 장소가 없습니다. 메인 무대를 더해 두면 앱의 무대 길찾기가 "검색 결과 없음" 없이 안내합니다.</li>}
      </ul>
      <div className="festival-row">
        <input value={label} placeholder="예: 메인 무대(노천극장)" onChange={(e) => setLabel(e.target.value)} aria-label="새 축제 장소 이름" />
        <button
          type="button"
          className={picking === 'place:new' ? 'on' : ''}
          disabled={!label.trim()}
          onClick={() => { const name = label; pickMap('place:new', (at) => { manager.addPlace(name, at); setLabel(''); }); }}
        >
          {picking === 'place:new' ? '지도에서 누르는 중…' : '지도에서 자리 찍어 더하기'}
        </button>
      </div>
    </div>
  );
}

function PlaceName({ value, placeholder, onCommit }: { value: string; placeholder?: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <input value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== value) onCommit(draft); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

const MAX_SIDE = 1600;
const toHex = (rgb: readonly number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const fromHex = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/**
 * 위치 기반 부스 자동 배치: 장소 이름(또는 지도 클릭)으로 자리를 정하고 배치표 사진을 붙이면, 사진의 블록을 찾아
 * 그 자리 둘레에 같은 배치로 부스를 만든다(확인 필요 표시). 만든 부스는 고른 채로 남아 바로 끌고 돌려 맞출 수 있다.
 */
export function BoothPhotoAtPlace({ manager, overlay, buildings, center, pickMap, picking }: {
  manager: FestivalManager;
  overlay: FestivalOverlay;
  buildings: { id: string; name?: string | null; ring: Position[] }[];
  center: Position;
  pickMap: PickMap;
  picking: string | null;
}) {
  const [query, setQuery] = useState('');
  const [spot, setSpot] = useState<{ name: string; position: Position; ring: Position[] | null } | null>(null);
  const [image, setImage] = useState<{ data: ImageData; file: string } | null>(null);
  const [colors, setColors] = useState<{ hex: string; share: number }[]>([]);
  const [color, setColor] = useState<string | null>(null);
  const [width, setWidth] = useState('3');
  const [bearing, setBearing] = useState('0');
  const [alignWall, setAlignWall] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const candidates: LocationCandidate[] = [
    ...(overlay.places ?? []).map((p) => ({ name: p.label, aliases: p.aliases ?? [], position: p.position ?? null })),
    ...buildings.filter((b) => b.name).map((b) => ({ name: b.name!, ring: b.ring })),
    ...[...new Set(overlay.booths.map((b) => b.zone).filter((z): z is string => !!z))].map((zone) => {
      const pts = overlay.booths.filter((b) => b.zone === zone).flatMap((b) => b.polygon);
      return { name: zone, position: pts.length ? [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length] as Position : null };
    }),
  ];

  const find = () => {
    setError(null);
    const found = findLocationSpot(query, candidates, center);
    if (!found) {
      setSpot(null);
      setError(`"${query}"을(를) 건물·축제 장소 이름에서 찾지 못했습니다. 지도에서 자리를 직접 눌러 주세요.`);
      return;
    }
    setSpot({ name: found.name, position: found.position, ring: found.ring });
  };

  const load = async (file: File) => {
    setError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const el = canvas.current ?? document.createElement('canvas');
      el.width = Math.max(1, Math.round(img.naturalWidth * scale));
      el.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = el.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('캔버스를 쓸 수 없습니다.');
      ctx.drawImage(img, 0, 0, el.width, el.height);
      const data = ctx.getImageData(0, 0, el.width, el.height);
      const suggested = suggestBlockColors(data, 5).map((c) => ({ hex: toHex(c.rgb), share: c.share }));
      setImage({ data, file: file.name });
      setColors(suggested);
      setColor(suggested[0]?.hex ?? null);
    } catch (err) {
      setError(`사진을 읽지 못했습니다. ${(err as Error).message}`);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const place = () => {
    if (!spot) { setError('먼저 자리를 정해 주세요(이름으로 찾기 또는 지도에서 누르기).'); return; }
    if (!image || !color) { setError('배치표 사진을 고르고 부스 블록 색을 골라 주세요.'); return; }
    const w = num(width);
    const b = num(bearing) ?? 0;
    if (w === null || w <= 0.5 || w > 20) { setError('부스 한 칸의 폭은 0.5~20 m로 넣어 주세요.'); return; }
    const blocks = detectBlocks(image.data, [{ key: 'booth', rgb: fromHex(color) }]);
    if (blocks.length === 0) { setError('사진에서 그 색의 네모 블록을 찾지 못했습니다. 다른 색을 골라 보세요.'); return; }
    // 벽 맞추기: 건물 앞이면 가장 가까운 벽 방향으로 사진의 가로줄을 돌린다(벽 각도 = 동쪽 기준 → 방위로 바꿔 더한다).
    const wall = alignWall && spot.ring ? nearestWallAngle(spot.ring, spot.position) : null;
    const up = wall !== null ? -wall : b;
    const { polygons } = placeBlocksAt(blocks, { center: spot.position, boothWidthM: w, photoUpBearingDeg: up });
    setError(null);
    manager.addPhotoBooths(polygons, spot.name.replace(/\s*(앞|옆|뒤|근처)$/, '') || null);
  };

  return (
    <div className="festival-photo-place">
      <p className="festival-hint">장소를 고르고 그 자리의 부스 배치표 사진을 붙이면, 사진 속 블록을 찾아 그 둘레에 부스를 만듭니다. 만든 부스는 함께 골라진 채라 바로 끌고 돌려 맞출 수 있습니다.</p>
      <div className="festival-row">
        <input list="festival-spot-names" value={query} placeholder="예: 한마당, 학생회관 앞, 신소재공학관 앞" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') find(); }} aria-label="장소 이름" />
        <datalist id="festival-spot-names">
          {candidates.map((c) => <option key={c.name} value={c.name} />)}
        </datalist>
        <button type="button" onClick={find} disabled={!query.trim()}>찾기</button>
        <button type="button" className={picking === 'spot' ? 'on' : ''} onClick={() => pickMap('spot', (at) => setSpot({ name: query.trim() || '지도에서 고른 자리', position: at, ring: null }))}>
          {picking === 'spot' ? '지도에서 누르는 중…' : '지도에서 누르기'}
        </button>
      </div>
      {spot && <p className="festival-state">자리: <b>{spot.name}</b> · {spot.position[0].toFixed(6)}, {spot.position[1].toFixed(6)}{spot.ring ? ' · 건물 벽 기준 가능' : ''}</p>}
      <label className="festival-field">
        부스 배치표 사진
        <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
      </label>
      <canvas ref={canvas} className="festival-photo-canvas" style={{ display: image ? 'block' : 'none', maxWidth: '100%' }} />
      {colors.length > 0 && (
        <div className="festival-row" role="radiogroup" aria-label="부스 블록 색">
          {colors.map((c) => (
            <button key={c.hex} type="button" className={c.hex === color ? 'seg on' : 'seg'} onClick={() => setColor(c.hex)} title={`사진의 ${Math.round(c.share * 100)}%`}>
              <span className="swatch" style={{ background: c.hex }} aria-hidden="true" /> {c.hex}
            </button>
          ))}
          <input type="color" value={color ?? '#000000'} onChange={(e) => setColor(e.target.value)} aria-label="블록 색 직접 고르기" />
        </div>
      )}
      <div className="festival-row">
        <label className="festival-field">
          부스 한 칸 폭(m)
          <input value={width} onChange={(e) => setWidth(e.target.value)} />
        </label>
        <label className="festival-field">
          사진 위쪽 방위(°, 북 0)
          <input value={bearing} onChange={(e) => setBearing(e.target.value)} disabled={alignWall && !!spot?.ring} />
        </label>
      </div>
      <label className="festival-field">
        건물 벽에 맞춰 돌리기(건물 앞일 때)
        <input type="checkbox" checked={alignWall} onChange={(e) => setAlignWall(e.target.checked)} />
      </label>
      {error && <p className="festival-error">{error}</p>}
      <button type="button" className="festival-primary" onClick={place} disabled={!spot || !image}>이 자리에 부스 블록 만들기</button>
    </div>
  );
}
