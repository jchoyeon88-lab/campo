// 축제 배치도 사진 → 오버레이 초안(core draftOverlayFromPhoto)을 만드는 카드.
// 사진은 브라우저 안에서만 읽는다(외부로 보내지 않는다). 사진 위 점을 찍고 지도에서 같은 곳을 눌러 기준점을 맞춘 뒤 초안을 만든다.
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  BOOTH_CATEGORIES,
  draftOverlayFromPhoto,
  localFrame,
  type BoothCategory,
  type FestivalGate,
  type FestivalOverlay,
  type PhotoAnchor,
  type Position,
} from '@campo/core';

/** 사진 위 점. 지도 자리는 아직 안 찍었으면 null. */
export interface AnchorDraft {
  image: [number, number];
  map: Position | null;
}

interface Props {
  campusId: string;
  festivalId?: string | null;
  name: string | null;
  gates: FestivalGate[];
  /** 주변 건물 외곽선(기준점을 고르고 줄·부스를 벽에 맞출 때 쓴다). */
  buildings: { id: string; name?: string | null; ring: Position[] }[];
  center: Position;
  anchors: AnchorDraft[];
  onAnchors: (anchors: AnchorDraft[]) => void;
  /** 지도에서 그 자리를 누르기를 기다리는 기준점 index. */
  anchorPick: number | null;
  onPickMap: (index: number | null) => void;
  onApply: (overlay: FestivalOverlay, warnings: string[]) => void;
  onClose: () => void;
}

const MAX_ANCHORS = 8;
const MAX_SIDE = 1600;

const hexRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16),
];

const CATEGORY_LABEL: Record<BoothCategory, string> = {
  food: '음식', goods: '물품', game: '게임', experience: '체험', stage: '무대', info: '안내', emergency: '응급', other: '기타',
};

export function FestivalPhoto({ campusId, festivalId, name, gates, buildings, center, anchors, onAnchors, anchorPick, onPickMap, onApply, onClose }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const image = useRef<ImageData | null>(null);
  const [size, setSize] = useState<{ width: number; height: number; file: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<{ key: string; color: string; category: BoothCategory; name: string }[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const draw = () => {
    const el = canvas.current;
    const data = image.current;
    if (!el || !data) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(data, 0, 0);
    ctx.save();
    ctx.lineWidth = Math.max(2, el.width / 400);
    ctx.font = `${Math.max(12, el.width / 45)}px sans-serif`;
    anchors.forEach((anchor, index) => {
      const [x, y] = anchor.image;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(6, el.width / 120), 0, Math.PI * 2);
      ctx.fillStyle = anchor.map ? 'rgba(34,197,94,0.85)' : 'rgba(239,68,68,0.85)';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(index + 1), x + Math.max(8, el.width / 90), y - Math.max(6, el.width / 120));
    });
    ctx.restore();
  };

  useEffect(draw, [anchors]);

  const load = async (file: File) => {
    setError(null);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const el = canvas.current;
      if (!el) return;
      el.width = width;
      el.height = height;
      const ctx = el.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, width, height);
      image.current = ctx.getImageData(0, 0, width, height);
      setSize({ width, height, file: file.name });
      onAnchors([]);
      onPickMap(null);
    } catch (err) {
      setError(`사진을 읽지 못했습니다. ${(err as Error).message}`);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const addAnchor = (event: MouseEvent<HTMLCanvasElement>) => {
    const el = canvas.current;
    if (!el || !image.current) return;
    if (anchors.length >= MAX_ANCHORS) {
      setError(`기준점은 ${MAX_ANCHORS}개까지 찍을 수 있습니다.`);
      return;
    }
    const rect = el.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * el.width) / rect.width;
    const y = ((event.clientY - rect.top) * el.height) / rect.height;
    onAnchors([...anchors, { image: [Math.round(x), Math.round(y)], map: null }]);
    setError(null);
  };

  const run = () => {
    const data = image.current;
    if (!data) {
      setError('먼저 배치도 사진을 골라 주세요.');
      return;
    }
    const ready: PhotoAnchor[] = anchors
      .filter((a): a is { image: [number, number]; map: Position } => a.map !== null)
      .map((a) => ({ image: a.image, map: a.map }));
    if (ready.length < 2) {
      setError('기준점이 2곳 이상 필요합니다. 사진 위 점을 찍고, 각 점에 대해 지도에서 같은 자리를 눌러 주세요.');
      return;
    }
    const placed = gates.filter((g) => g.position !== null && g.position !== undefined);
    if (placed.length === 0) {
      setError('자리(좌표)가 있는 게이트가 없습니다. 게이트를 먼저 만들어 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    // 무거운 계산이 화면을 막지 않게 한 프레임 뒤에 돌린다.
    window.setTimeout(() => {
      try {
        const result = draftOverlayFromPhoto(data, {
          campus_id: campusId,
          festival_id: festivalId ?? null,
          name,
          frame: localFrame(center),
          buildings,
          gates: placed.map((g) => ({
            id: g.id, label: g.label, zone: g.zone ?? null, color: g.color, node_id: g.node_id ?? null, position: g.position!,
          })),
          anchors: ready,
          // 대기열 색은 게이트 색 그대로(사진의 줄 색과 같은 색으로 칠해 둔 배치도여야 찾는다).
          queueColors: placed.map((g) => ({ key: `queue-${g.id}`, gate_id: g.id, rgb: hexRgb(g.color), color_name: null, label: null, width_m: 3 })),
          boothColors: rules.map((r) => ({ key: r.key, rgb: hexRgb(r.color), category: r.category, name: r.name.trim() === '' ? null : r.name })),
        });
        if (!result.overlay) {
          setError(result.warnings.join(' '));
        } else {
          // 자리(좌표)가 없어 초안에서 빠진 게이트는 지우지 않고 그대로 둔다.
          const kept = gates.filter((g) => g.position === null || g.position === undefined);
          onApply(kept.length > 0 ? { ...result.overlay, gates: [...result.overlay.gates, ...kept] } : result.overlay, result.warnings);
        }
      } catch (err) {
        setError(`초안을 만들지 못했습니다. ${(err as Error).message}`);
      } finally {
        setBusy(false);
      }
    }, 0);
  };

  return (
    <section className="festival-photo-card" aria-label="사진으로 축제 오버레이 초안 만들기">
      <header className="festival-head">
        <div>
          <h2>사진으로 초안 만들기</h2>
          <p className="festival-sub">배치도·안내판 사진에서 대기열 줄과 부스 블록을 찾아 초안을 만듭니다.</p>
        </div>
        <button type="button" className="festival-close" onClick={onClose} aria-label="사진 창 닫기">✕</button>
      </header>

      <ol className="festival-steps">
        <li>사진을 고릅니다(긴 변 1600 px로 줄여 읽습니다).</li>
        <li>사진 위 건물 모서리를 2~4곳 찍습니다(초록 = 지도 자리까지 정함).</li>
        <li>각 점의 <b>지도에서</b>를 누르고 지도의 같은 모서리를 누릅니다.</li>
        <li>초안을 만든 뒤 지도에서 끌어 고치고 저장합니다.</li>
      </ol>

      <input
        ref={input}
        type="file"
        accept="image/*"
        className="visually-hidden-input"
        aria-label="배치도 사진"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void load(file);
        }}
      />
      <div className="festival-actions">
        <button type="button" onClick={() => input.current?.click()}>사진 고르기</button>
        {size && <span className="festival-hint">{size.file} · {size.width}×{size.height}</span>}
      </div>

      <canvas ref={canvas} className="festival-canvas" onClick={addAnchor} title="사진 위에서 기준점을 찍습니다" />

      {anchors.length > 0 && (
        <ul className="festival-anchors">
          {anchors.map((anchor, index) => (
            <li key={`${index}-${anchor.image[0]}-${anchor.image[1]}`}>
              <span className={anchor.map ? 'dot ok' : 'dot'} aria-hidden="true" />
              <span>{index + 1}. 사진 ({anchor.image[0]}, {anchor.image[1]})</span>
              <span className="festival-hint">
                {anchor.map ? `지도 ${anchor.map[0].toFixed(6)}, ${anchor.map[1].toFixed(6)}` : '지도 자리 없음'}
              </span>
              <button type="button" className={anchorPick === index ? 'on' : ''} onClick={() => onPickMap(anchorPick === index ? null : index)}>
                {anchorPick === index ? '지도 누르는 중…' : '지도에서'}
              </button>
              <button type="button" onClick={() => onAnchors(anchors.filter((_, i) => i !== index))} aria-label={`${index + 1}번 기준점 지우기`}>✕</button>
            </li>
          ))}
        </ul>
      )}

      <details className="festival-section" open={rules.length > 0}>
        <summary>부스 색 ({rules.length})</summary>
        <p className="festival-hint">배치도에 부스를 종류별 색으로 칠했으면 그 색을 더합니다. 찾은 블록은 네모나게 옮겨집니다.</p>
        <ul className="festival-anchors">
          {rules.map((rule, index) => (
            <li key={rule.key}>
              <input
                type="color"
                value={rule.color}
                aria-label={`${index + 1}번 부스 색`}
                onChange={(e) => setRules(rules.map((r, i) => (i === index ? { ...r, color: e.target.value } : r)))}
              />
              <select
                value={rule.category}
                aria-label={`${index + 1}번 부스 종류`}
                onChange={(e) => setRules(rules.map((r, i) => (i === index ? { ...r, category: e.target.value as BoothCategory } : r)))}
              >
                {BOOTH_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </select>
              <input
                value={rule.name}
                placeholder="이름(비워도 됨)"
                onChange={(e) => setRules(rules.map((r, i) => (i === index ? { ...r, name: e.target.value } : r)))}
              />
              <button type="button" onClick={() => setRules(rules.filter((_, i) => i !== index))} aria-label={`${index + 1}번 부스 색 지우기`}>✕</button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            let n = rules.length + 1;
            while (rules.some((r) => r.key === `booth-color-${n}`)) n++;
            setRules([...rules, { key: `booth-color-${n}`, color: '#0EA5E9', category: 'goods', name: '' }]);
          }}
        >
          부스 색 더하기
        </button>
      </details>

      {error && <p className="festival-error-text">{error}</p>}
      {anchorPick !== null && <p className="festival-warn-text">지도에서 {anchorPick + 1}번 기준점에 해당하는 자리를 누르세요.</p>}

      <div className="festival-actions">
        <button type="button" className="festival-primary" onClick={run} disabled={busy}>{busy ? '만드는 중…' : '초안 만들기'}</button>
        <button type="button" onClick={onClose}>닫기</button>
      </div>
      <p className="festival-hint">글자(부스 이름·번호)는 사진에서 읽지 않습니다. 이름은 만든 뒤 채워 주세요.</p>
    </section>
  );
}
