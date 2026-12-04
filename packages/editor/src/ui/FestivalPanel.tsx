// 축제 오버레이 편집 카드(지도 오른쪽에 뜬다). 토글이 켜졌을 때만 보인다.
// 목록에서 고르면 지도에 그 꼭짓점이 나오고, 지도에서 끌거나 우클릭으로 고친다. 여기서는 이름·색·종류 같은 값을 넣는다.
import { useEffect, useState, type ReactNode } from 'react';
import { BOOTH_CATEGORIES, gateLabel, type BoothCategory, type FestivalOverlay, type Position } from '@campo/core';
import {
  boothColor,
  boothLabel,
  festivalSummaryText,
  queueLabel,
} from '../model/festival.ts';
import type { FestivalManager } from '../app/useFestival.ts';
import { BoothGroupTools, BoothPhotoAtPlace, FestivalPlaces, type PickMap } from './FestivalBoothTools.tsx';

const CATEGORY_LABEL: Record<BoothCategory, string> = {
  food: '음식', goods: '물품', game: '게임', experience: '체험', stage: '무대', info: '안내', emergency: '응급', other: '기타',
};

interface Props {
  manager: FestivalManager;
  campusName: string;
  onClose: () => void;
  onOpenPhoto: () => void;
  /** 지도에서 사각형 두 모서리를 찍는 중인가. */
  boothDraw: boolean;
  onBoothDraw: (on: boolean) => void;
  /** 지도에서 새 게이트 자리를 찍는 중인가. */
  gatePick: boolean;
  onGatePick: (on: boolean) => void;
  photoOpen: boolean;
  /** 지도에서 한 점을 찍어 받기(장소 자리·부스 배치 자리). */
  pickMap: PickMap;
  /** 지금 지도에서 찍는 중인 것(없으면 null). */
  picking: string | null;
  /** 장소 이름으로 자리를 찾을 건물(이름·외곽선)과 캠퍼스 중심. */
  buildings: { id: string; name?: string | null; ring: Position[] }[];
  center: Position;
}

export function FestivalPanel({ manager, campusName, onClose, onOpenPhoto, boothDraw, onBoothDraw, gatePick, onGatePick, photoOpen, pickMap, picking, buildings, center }: Props) {
  const { overlay, selection } = manager;
  return (
    <aside className="festival-panel" aria-label="축제 오버레이 편집">
      <header className="festival-head">
        <div>
          <h2>축제 오버레이</h2>
          <p className="festival-sub">{campusName} · 게이트 색·대기열 줄·부스 블록</p>
        </div>
        <button type="button" className="festival-close" onClick={onClose} title="축제 오버레이를 끕니다(지도에서 숨김)" aria-label="축제 오버레이 끄기">✕</button>
      </header>

      {manager.loadProblems.length > 0 && (
        <div className="festival-error">
          <b>festival-overlay.json을 읽지 못했습니다.</b>
          <ul>{manager.loadProblems.map((p) => <li key={p}>{p}</li>)}</ul>
          <p>파일을 고친 뒤 편집기를 새로 열어 주세요.</p>
        </div>
      )}

      {!overlay && manager.loadProblems.length === 0 && (
        <div className="festival-empty">
          <p>이 캠퍼스에는 축제 오버레이 파일이 없습니다. 축제 기간의 게이트·대기열·부스를 따로 그리려면 새로 시작하세요.</p>
          <p className="festival-hint">축제 지도는 보통 <code>hanyang-seoul-festival</code> 캠퍼스에 있습니다.</p>
          <button type="button" className="festival-primary" onClick={manager.startNew}>빈 축제 오버레이 만들기</button>
        </div>
      )}

      {overlay && (
        <>
          <p className="festival-summary">{festivalSummaryText(overlay)}</p>
          <p className="festival-state">
            {manager.dirty ? <b>저장하지 않은 변경이 있습니다.</b> : '저장된 값과 같습니다.'}
            {overlay.draft === true ? ' · 초안(draft)' : ''}
          </p>

          {manager.problems.length > 0 && (
            <div className="festival-error">
              <b>저장하기 전에 고칠 것 {manager.problems.length}개</b>
              <ul>{manager.problems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {manager.notes.length > 0 && (
            <ul className="festival-notes">{manager.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          )}
          {manager.draftWarnings.length > 0 && (
            <div className="festival-warn">
              <b>사진 초안에서 알린 것</b>
              <ul>{manager.draftWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
              <button type="button" onClick={manager.clearDraftWarnings}>알림 닫기</button>
            </div>
          )}

          <div className="festival-actions">
            <button type="button" onClick={manager.undo} disabled={!manager.canUndo}>되돌리기</button>
            <button type="button" onClick={manager.redo} disabled={!manager.canRedo}>다시 하기</button>
            <button type="button" onClick={manager.markReviewed} disabled={overlay.draft !== true && !overlay.booths.some((b) => b.review === true)}>초안 확인 완료</button>
          </div>
          <div className="festival-actions">
            <button type="button" className={photoOpen ? 'on' : ''} onClick={onOpenPhoto}>사진으로 초안 만들기</button>
            <button
              type="button"
              className={gatePick ? 'on' : ''}
              onClick={() => onGatePick(!gatePick)}
              title="지도를 눌러 새 게이트 자리를 정합니다."
            >
              {gatePick ? '게이트 자리 누르는 중…' : '게이트 추가'}
            </button>
            <button
              type="button"
              className={boothDraw ? 'on' : ''}
              onClick={() => onBoothDraw(!boothDraw)}
              title="지도에서 사각형의 두 모서리를 차례로 누릅니다."
            >
              {boothDraw ? '부스 두 모서리 누르는 중…' : '부스 추가(지도)'}
            </button>
          </div>
          {(boothDraw || gatePick) && (
            <p className="festival-hint">
              {boothDraw ? '지도에서 부스의 두 모서리를 차례로 누르세요. Esc로 그만둡니다.' : '지도에서 새 게이트 자리를 누르세요. Esc로 그만둡니다.'}
            </p>
          )}

          <Section title={`게이트 (${overlay.gates.length})`}>
            <ul className="festival-list">
              {overlay.gates.map((gate) => (
                <li key={gate.id}>
                  <button
                    type="button"
                    className={selection?.kind === 'gate' && selection.id === gate.id ? 'row on' : 'row'}
                    onClick={() => manager.select({ kind: 'gate', id: gate.id })}
                  >
                    <span className="swatch" style={{ background: gate.color }} aria-hidden="true" />
                    {gateLabel(gate)}
                    <span className="row-sub">{gate.id}</span>
                  </button>
                </li>
              ))}
              {overlay.gates.length === 0 && <li className="empty">게이트가 없습니다. 게이트를 먼저 더해 주세요.</li>}
            </ul>
          </Section>

          <Section title={`대기열 (${overlay.queues.length})`}>
            <ul className="festival-list">
              {overlay.queues.map((queue) => (
                <li key={queue.id}>
                  <button
                    type="button"
                    className={selection?.kind === 'queue' && selection.id === queue.id ? 'row on' : 'row'}
                    onClick={() => manager.select({ kind: 'queue', id: queue.id, segment: 0 })}
                  >
                    <span className="swatch" style={{ background: queue.color }} aria-hidden="true" />
                    {queueLabel(queue)}
                    <span className="row-sub">구간 {queue.segments.length}</span>
                  </button>
                </li>
              ))}
              {overlay.queues.length === 0 && <li className="empty">대기열이 없습니다.</li>}
            </ul>
          </Section>

          <Section title={`부스 (${overlay.booths.length})`}>
            <ul className="festival-list">
              {overlay.booths.map((booth) => (
                <li key={booth.id}>
                  <button
                    type="button"
                    className={manager.boothIds.includes(booth.id) ? 'row on' : 'row'}
                    onClick={(e) => (e.shiftKey ? manager.toggleBoothPick(booth.id) : manager.select({ kind: 'booth', id: booth.id }))}
                    title="Shift+클릭으로 여러 개 고르기"
                  >
                    <span className="swatch" style={{ background: boothColor(overlay, booth) }} aria-hidden="true" />
                    <span className="row-name">{boothLabel(booth)}</span>
                    <span className="row-sub">{booth.id}{booth.review === true ? ' · 확인 필요' : ''}</span>
                  </button>
                </li>
              ))}
              {overlay.booths.length === 0 && <li className="empty">부스가 없습니다. 지도에서 그리거나 사진으로 초안을 만드세요.</li>}
            </ul>
          </Section>

          <Section title="부스 도구">
            <label className="festival-field">
              마그넷(이웃 부스 변·대기열 기준선·건물 벽에 붙이기)
              <input type="checkbox" checked={manager.magnet} onChange={(e) => manager.setMagnet(e.target.checked)} />
            </label>
            <p className="festival-hint">부스를 눌러 고르고, 안쪽을 끌어 옮깁니다. Shift+클릭으로 여러 개를 고르거나 Shift+끌기로 상자 안 부스를 한꺼번에 고릅니다.</p>
          </Section>

          <Section title="장소에 배치표 사진으로 부스 만들기">
            <BoothPhotoAtPlace manager={manager} overlay={overlay} buildings={buildings} center={center} pickMap={pickMap} picking={picking} />
          </Section>

          <Section title={`축제 장소 (${overlay.places?.length ?? 0})`}>
            <FestivalPlaces manager={manager} overlay={overlay} pickMap={pickMap} picking={picking} />
          </Section>

          {selection && <SelectedEditor manager={manager} overlay={overlay} />}
          {(selection?.kind === 'booth' || selection?.kind === 'booths') && <BoothGroupTools manager={manager} overlay={overlay} />}
        </>
      )}
    </aside>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="festival-section" open>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

/** 고른 것의 값 입력. 지도에서 고친 값도 여기에 바로 보인다. */
function SelectedEditor({ manager, overlay }: { manager: FestivalManager; overlay: FestivalOverlay }) {
  const { selection } = manager;
  if (!selection) return null;

  if (selection.kind === 'gate') {
    const gate = overlay.gates.find((g) => g.id === selection.id);
    if (!gate) return null;
    return (
      <div className="festival-editor">
        <h3>게이트 {gate.id}</h3>
        <TextField label="이름" value={gate.label} onCommit={(v) => manager.updateGate(gate.id, { label: v })} />
        <TextField label="구역(존)" value={gate.zone ?? ''} placeholder="예: 한양존" onCommit={(v) => manager.updateGate(gate.id, { zone: v.trim() === '' ? null : v })} />
        <label className="festival-field">
          색
          <input type="color" value={gate.color} onChange={(e) => manager.updateGate(gate.id, { color: e.target.value })} />
        </label>
        <TextField label="지도 지점 id" value={gate.node_id ?? ''} placeholder="예: n_out_okpk39" onCommit={(v) => manager.updateGate(gate.id, { node_id: v.trim() === '' ? null : v.trim() })} />
        <p className="festival-hint">자리: {gate.position ? `${gate.position[0].toFixed(6)}, ${gate.position[1].toFixed(6)}` : '없음'}</p>
        <button type="button" className="danger" onClick={() => manager.deleteGate(gate.id)}>게이트 지우기</button>
      </div>
    );
  }

  if (selection.kind === 'queue') {
    const queue = overlay.queues.find((q) => q.id === selection.id);
    if (!queue) return null;
    const segment = queue.segments[selection.segment];
    return (
      <div className="festival-editor">
        <h3>대기열 {queueLabel(queue)}</h3>
        <div className="festival-segments">
          {queue.segments.map((s, i) => (
            <button
              key={i}
              type="button"
              className={i === selection.segment ? 'seg on' : 'seg'}
              onClick={() => manager.select({ kind: 'queue', id: queue.id, segment: i })}
              title={`${s.type === 'line' ? '실선' : '끊긴 곳(점선)'} · 점 ${s.coordinates.length}개`}
            >
              {i + 1}. {s.type === 'line' ? '실선' : '점선'}
            </button>
          ))}
        </div>
        {segment && (
          <>
            <p className="festival-hint">고른 구간: {segment.type === 'line' ? '실선' : '끊긴 곳(점선)'} · 꼭짓점 {segment.coordinates.length}개. 지도에서 꼭짓점을 끌고, 변을 우클릭하면 꼭짓점이 늘고 꼭짓점을 우클릭하면 줄어듭니다.</p>
            <div className="festival-actions">
              <button type="button" onClick={manager.toggleSelectedSegment}>
                {segment.type === 'line' ? '이 구간을 끊긴 곳(점선)으로' : '이 구간을 실선으로'}
              </button>
              <SplitButton count={segment.coordinates.length} onSplit={manager.splitSelectedSegment} />
            </div>
          </>
        )}
        <TextField label="이름" value={queue.label ?? ''} onCommit={(v) => manager.updateQueue(queue.id, { label: v.trim() === '' ? null : v })} />
        <TextField label="색 이름" value={queue.color_name ?? ''} placeholder="예: 노랑" onCommit={(v) => manager.updateQueue(queue.id, { color_name: v.trim() === '' ? null : v })} />
        <TextField label="줄 폭(m)" value={String(queue.width_m ?? 3)} onCommit={(v) => manager.updateQueue(queue.id, { width_m: Number(v) })} />
        <TextField label="시작 지점 id" value={queue.from_node_id ?? ''} onCommit={(v) => manager.updateQueue(queue.id, { from_node_id: v.trim() === '' ? null : v.trim() })} />
        <TextField label="게이트 지점 id" value={queue.to_node_id ?? ''} onCommit={(v) => manager.updateQueue(queue.id, { to_node_id: v.trim() === '' ? null : v.trim() })} />
        <button type="button" className="danger" onClick={() => manager.deleteQueue(queue.id)}>대기열 지우기</button>
      </div>
    );
  }

  if (selection.kind === 'booths') return null;
  const booth = overlay.booths.find((b) => b.id === selection.id);
  if (!booth) return null;
  return (
    <div className="festival-editor">
      <h3>부스 {booth.id}</h3>
      <TextField label="이름" value={booth.name ?? ''} placeholder="예: 축구 유니폼" onCommit={(v) => manager.updateBooth(booth.id, { name: v })} />
      <label className="festival-field">
        종류
        <select value={booth.category ?? 'other'} onChange={(e) => manager.updateBooth(booth.id, { category: e.target.value as BoothCategory })}>
          {BOOTH_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]} ({c})</option>)}
        </select>
      </label>
      <TextField label="부스 번호" value={booth.number == null ? '' : String(booth.number)} onCommit={(v) => manager.updateBooth(booth.id, { number: v.trim() === '' ? null : Number(v) })} />
      <label className="festival-field">
        게이트
        <select value={booth.gate_id ?? ''} onChange={(e) => manager.updateBooth(booth.id, { gate_id: e.target.value === '' ? null : e.target.value })}>
          <option value="">(없음)</option>
          {overlay.gates.map((g) => <option key={g.id} value={g.id}>{gateLabel(g)}</option>)}
        </select>
      </label>
      <TextField label="구역(존)" value={booth.zone ?? ''} onCommit={(v) => manager.updateBooth(booth.id, { zone: v.trim() === '' ? null : v })} />
      <label className="festival-field">
        확인 필요(review)
        <input type="checkbox" checked={booth.review === true} onChange={(e) => manager.updateBooth(booth.id, { review: e.target.checked })} />
      </label>
      <p className="festival-hint">꼭짓점 {booth.polygon.length - 1}개 · 넓이 {Math.round(areaM2(booth.polygon))} m². 지도에서 꼭짓점을 끌고, 변/꼭짓점을 우클릭해 더하거나 지웁니다.</p>
      <div className="festival-move">
        <button type="button" onClick={() => manager.moveSelectedBooth(0, 0.5)}>↑ 0.5 m</button>
        <button type="button" onClick={() => manager.moveSelectedBooth(-0.5, 0)}>← 0.5 m</button>
        <button type="button" onClick={() => manager.moveSelectedBooth(0.5, 0)}>→ 0.5 m</button>
        <button type="button" onClick={() => manager.moveSelectedBooth(0, -0.5)}>↓ 0.5 m</button>
      </div>
      <button type="button" className="danger" onClick={() => manager.deleteBooth(booth.id)}>부스 지우기</button>
    </div>
  );
}

/** 구간 나누기: 가운데 꼭짓점에서 둘로 나눈다(나눈 뒤 각각을 실선·점선으로 바꿀 수 있다). */
function SplitButton({ count, onSplit }: { count: number; onSplit: (index: number) => void }) {
  if (count <= 2) return null;
  const middle = Math.floor(count / 2);
  return (
    <button type="button" onClick={() => onSplit(middle)} title="가운데 꼭짓점에서 구간을 둘로 나눕니다">
      구간 나누기
    </button>
  );
}

function TextField({ label, value, placeholder, onCommit }: { label: string; value: string; placeholder?: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <label className="festival-field">
      {label}
      <input
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </label>
  );
}

/** 부스 넓이(m²): 신발끈 공식(등각 국소 평면). */
function areaM2(polygon: readonly Position[]): number {
  if (polygon.length < 4) return 0;
  const lat = polygon[0]![1];
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110574;
  let sum = 0;
  for (let i = 0; i + 1 < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[i + 1]!;
    sum += a[0] * kx * (b[1] * ky) - b[0] * kx * (a[1] * ky);
  }
  return Math.abs(sum / 2);
}
