// 축제 오버레이 편집의 화면 상태와 동작(토글, 고르기, 되돌리기, 사진 초안 적용, 저장 텍스트).
//
// 오버레이는 편집 엔진(EditState) 밖의 자료라 그 history·저장 흐름에 섞지 않고, 이 훅이 자기 되돌리기 기록을 들고 있다.
// 저장할 때는 fileText()를 캠퍼스 파일 묶음에 더하고, 저장이 끝나면 markSaved()를 부른다.
import { useEffect, useMemo, useState } from 'react';
import type { FestivalOverlay, Position } from '@campo/core';
import type { Session } from '../model/session.ts';
import {
  addBoothFromRectangle,
  addGate,
  festivalCanonical,
  festivalChanged,
  festivalNotes,
  festivalProblems,
  festivalSaveText,
  insertBoothCorner,
  insertQueueVertex,
  markReviewed,
  moveBooth,
  moveBoothCorner,
  moveQueueVertex,
  newFestivalOverlay,
  readFestivalOverlay,
  removeBooth,
  removeBoothCorner,
  removeGate,
  removeQueue,
  removeQueueVertex,
  setBooth,
  setGate,
  setQueue,
  splitQueueSegment,
  toggleSegmentType,
  type BoothPatch,
  type FestivalEdit,
  type FestivalSelection,
  FESTIVAL_OVERLAY_FILE,
  type GatePatch,
  type QueuePatch,
} from '../model/festival.ts';
import {
  addBoothPolygons,
  addPlace,
  alignBoothsIn,
  boxSelectBooths,
  moveBoothsBy,
  removeBooths,
  removePlace,
  resizeBoothsTo,
  rotateBoothsBy,
  selectedBoothIds,
  selectionOfBooths,
  setBoothsAngle,
  setPlace,
  snapMove,
  snapRotation,
  snapTargetsFor,
  toggleBooth,
  type PlacePatch,
} from '../model/festivalBooths.ts';

export interface FestivalManager {
  /** 토글: 켜야 지도에 오버레이가 보이고 편집된다. 기본은 꺼짐. */
  enabled: boolean;
  toggle: () => void;
  /** 이 캠퍼스의 오버레이. 파일이 없으면 null. */
  overlay: FestivalOverlay | null;
  /** 파일을 읽지 못했을 때(스키마·JSON 오류)의 문제 목록. */
  loadProblems: string[];
  /** 저장을 막는 문제(없으면 저장 가능). */
  problems: string[];
  /** 사람이 확인할 것들(초안, 이름 없는 부스). */
  notes: string[];
  /** 마지막으로 불러오거나 저장한 값과 다른가. */
  dirty: boolean;
  selection: FestivalSelection;
  select: (hit: FestivalSelection) => void;
  /** 사진 초안을 만들었을 때의 경고(화면에 보여 준다). */
  draftWarnings: string[];
  clearDraftWarnings: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  /** 지도에서 고른 것의 꼭짓점을 고친다. */
  moveVertex: (index: number, to: Position) => void;
  insertVertex: (side: number, at: Position) => void;
  removeVertex: (index: number) => void;
  /** 고른 대기열 구간의 종류(실선 ↔ 끊긴 곳)를 바꾼다. */
  toggleSelectedSegment: () => void;
  /** 고른 대기열 구간을 꼭짓점 index에서 둘로 나눈다. */
  splitSelectedSegment: (index: number) => void;
  deleteSelected: () => void;
  updateGate: (gateId: string, patch: GatePatch) => void;
  addGateAt: (position: Position) => void;
  deleteGate: (gateId: string) => void;
  updateQueue: (queueId: string, patch: QueuePatch) => void;
  deleteQueue: (queueId: string) => void;
  updateBooth: (boothId: string, patch: BoothPatch) => void;
  /** 지도에서 사각형의 두 모서리를 찍어 새 부스를 만든다. */
  addBoothRectangle: (a: Position, b: Position) => void;
  moveSelectedBooth: (eastM: number, northM: number) => void;
  /** 지도에서 고른 부스를 끌어 옮겼다(경도·위도 차). */
  moveSelectedBy: (dLng: number, dLat: number) => void;
  deleteBooth: (boothId: string) => void;
  markReviewed: () => void;
  /** 사진 초안(경고와 함께). 지금 값이 있으면 확인을 받고 바꾼다. */
  applyDraft: (draft: FestivalOverlay, warnings: string[], confirm: (question: string) => boolean) => void;
  /** 이 캠퍼스에 오버레이 파일이 없을 때 새로 시작한다. */
  startNew: () => void;
  /** 저장할 파일. 저장을 막는 문제가 있으면 null과 이유. */
  fileText: () => { path: string; text: string } | { error: string } | null;
  /** 저장이 끝났다: 오버레이에 저장 날짜를 적고 '바뀐 것 없음'으로 만든다. */
  markSaved: () => void;
  /** 고른 부스 id들(하나·여러 개). */
  boothIds: string[];
  /** Shift+클릭: 부스를 고르기에 더하거나 뺀다. */
  toggleBoothPick: (boothId: string) => void;
  /** Shift+끌어 상자 안의 부스를 고른다(add면 더한다). */
  boxSelect: (a: Position, b: Position, add: boolean) => void;
  /** 마그넷(이웃 부스 변·대기열 기준선·건물 벽에 붙이기). 기본 켜짐. */
  magnet: boolean;
  setMagnet: (on: boolean) => void;
  /** 끄는 거리를 마그넷으로 고친 값(마그넷이 꺼져 있으면 그대로). */
  snapDrag: (ids: string[], dLng: number, dLat: number) => [number, number];
  /** 고른 부스들을 함께 옮긴다(경도·위도 차, 마그넷 적용 뒤의 값). */
  moveBoothsBy: (dLng: number, dLat: number) => void;
  rotateBoothsBy: (angleDeg: number) => void;
  setBoothsAngle: (angleDeg: number) => void;
  resizeBooths: (widthM: number | null, depthM: number | null) => void;
  alignBooths: (gapM: number) => void;
  /** 이웃 부스·건물 벽 방향에 각도를 맞춘다(마그넷). */
  snapBoothsAngle: () => void;
  deleteBooths: () => void;
  addPlace: (label: string, position: Position | null) => void;
  updatePlace: (placeId: string, patch: PlacePatch) => void;
  deletePlace: (placeId: string) => void;
  /** 사진 블록을 부스로 더하고 그것들을 고른다. */
  addPhotoBooths: (polygons: Position[][], zone: string | null) => void;
}

const PATCH_MAX = 50;

export function useFestival(
  session: Session,
  notify: { info: (text: string) => void; fail: (text: string) => void; confirm: (question: string) => boolean },
  /** 마그넷이 붙는 건물 외곽선(지도 편집 데이터). */
  buildingRings: readonly (readonly Position[])[] = [],
): FestivalManager {
  const initial = useMemo(() => readFestivalOverlay(session.festival?.text ?? null), [session]);
  const [overlay, setOverlay] = useState<FestivalOverlay | null>(initial.overlay);
  const [savedText, setSavedText] = useState<string | null>(initial.overlay ? festivalCanonical(initial.overlay) : null);
  const [enabled, setEnabled] = useState(false);
  const [selection, setSelection] = useState<FestivalSelection>(null);
  const [draftWarnings, setDraftWarnings] = useState<string[]>([]);
  const [past, setPast] = useState<FestivalOverlay[]>([]);
  const [future, setFuture] = useState<FestivalOverlay[]>([]);
  const [magnet, setMagnet] = useState(true);

  const { info, fail, confirm } = notify;

  /** 새 값으로 바꾸고 되돌리기 기록에 남긴다. */
  const apply = (next: FestivalOverlay, text?: string) => {
    setOverlay((current) => {
      if (current) {
        setPast((p) => [...p.slice(-(PATCH_MAX - 1)), current]);
        setFuture([]);
      }
      return next;
    });
    if (text) info(text);
  };
  /** 편집 결과: 실패면 이유를 알리고 false. */
  const run = (edit: FestivalEdit, text?: string): boolean => {
    if (!edit.ok) {
      fail(edit.error);
      return false;
    }
    apply(edit.overlay, text);
    return true;
  };

  // 고른 것이 사라졌으면(지우기·되돌리기) 고르기를 놓는다.
  useEffect(() => {
    if (!selection || !overlay) return;
    if (selection.kind === 'booths') {
      const left = selection.ids.filter((id) => overlay.booths.some((b) => b.id === id));
      if (left.length !== selection.ids.length) setSelection(selectionOfBooths(left));
      return;
    }
    const gone = selection.kind === 'gate' ? !overlay.gates.some((g) => g.id === selection.id)
      : selection.kind === 'queue' ? !overlay.queues.some((q) => q.id === selection.id && q.segments.length > selection.segment)
        : !overlay.booths.some((b) => b.id === selection.id);
    if (gone) setSelection(null);
  }, [overlay, selection]);

  const problems = useMemo(() => (overlay ? festivalProblems(overlay) : []), [overlay]);
  const notes = useMemo(() => (overlay ? festivalNotes(overlay) : []), [overlay]);
  const dirty = festivalChanged(overlay, savedText);

  const moveVertex = (index: number, to: Position) => {
    if (!overlay || !selection) return;
    if (selection.kind === 'queue') run(moveQueueVertex(overlay, selection.id, selection.segment, index, to));
    else if (selection.kind === 'booth') run(moveBoothCorner(overlay, selection.id, index, to));
  };
  const insertVertex = (side: number, at: Position) => {
    if (!overlay || !selection) return;
    if (selection.kind === 'queue') run(insertQueueVertex(overlay, selection.id, selection.segment, side, at), '꼭짓점을 더했습니다.');
    else if (selection.kind === 'booth') run(insertBoothCorner(overlay, selection.id, side, at), '꼭짓점을 더했습니다.');
  };
  const removeVertex = (index: number) => {
    if (!overlay || !selection) return;
    if (selection.kind === 'queue') run(removeQueueVertex(overlay, selection.id, selection.segment, index), '꼭짓점을 지웠습니다.');
    else if (selection.kind === 'booth') run(removeBoothCorner(overlay, selection.id, index), '꼭짓점을 지웠습니다.');
  };
  const toggleSelectedSegment = () => {
    if (!overlay || selection?.kind !== 'queue') return;
    run(toggleSegmentType(overlay, selection.id, selection.segment), '구간 종류를 바꿨습니다.');
  };
  const splitSelectedSegment = (index: number) => {
    if (!overlay || selection?.kind !== 'queue') return;
    run(splitQueueSegment(overlay, selection.id, selection.segment, index), '구간을 나눴습니다.');
  };
  const deleteSelected = () => {
    if (!overlay || !selection) return;
    if (selection.kind === 'queue') {
      if (run(removeQueue(overlay, selection.id), '대기열을 지웠습니다.')) setSelection(null);
    } else if (selection.kind === 'booth') {
      if (run(removeBooth(overlay, selection.id), '부스를 지웠습니다.')) setSelection(null);
    } else if (selection.kind === 'booths') {
      if (run(removeBooths(overlay, selection.ids), `부스 ${selection.ids.length}개를 지웠습니다.`)) setSelection(null);
    } else if (run(removeGate(overlay, selection.id), '게이트를 지웠습니다.')) {
      setSelection(null);
    }
  };
  const boothIds = selectedBoothIds(selection);

  return {
    enabled,
    toggle: () => {
      setEnabled((on) => {
        if (on) {
          setSelection(null);
          setDraftWarnings([]);
        }
        return !on;
      });
    },
    overlay,
    loadProblems: initial.problems,
    problems,
    notes,
    dirty,
    selection,
    select: setSelection,
    draftWarnings,
    clearDraftWarnings: () => setDraftWarnings([]),
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo: () => {
      const prev = past[past.length - 1];
      if (!prev) return;
      setPast(past.slice(0, -1));
      setFuture(overlay ? [overlay, ...future].slice(0, PATCH_MAX) : future);
      setOverlay(prev);
      info('축제 오버레이를 되돌렸습니다.');
    },
    redo: () => {
      const next = future[0];
      if (!next) return;
      setFuture(future.slice(1));
      setPast(overlay ? [...past.slice(-(PATCH_MAX - 1)), overlay] : past);
      setOverlay(next);
      info('축제 오버레이를 다시 했습니다.');
    },
    moveVertex,
    insertVertex,
    removeVertex,
    toggleSelectedSegment,
    splitSelectedSegment,
    deleteSelected,
    updateGate: (gateId, patch) => {
      if (overlay) run(setGate(overlay, gateId, patch), '게이트를 고쳤습니다.');
    },
    addGateAt: (position) => {
      if (!overlay) return;
      const edit = addGate(overlay, position);
      if (run(edit, '게이트를 더했습니다. 이름·색을 정해 주세요.') && edit.ok) {
        setSelection({ kind: 'gate', id: edit.overlay.gates[edit.overlay.gates.length - 1]!.id });
      }
    },
    deleteGate: (gateId) => {
      if (overlay && run(removeGate(overlay, gateId), '게이트를 지웠습니다.')) setSelection(null);
    },
    updateQueue: (queueId, patch) => {
      if (overlay) run(setQueue(overlay, queueId, patch), '대기열을 고쳤습니다.');
    },
    deleteQueue: (queueId) => {
      if (overlay && run(removeQueue(overlay, queueId), '대기열을 지웠습니다.')) setSelection(null);
    },
    updateBooth: (boothId, patch) => {
      if (overlay) run(setBooth(overlay, boothId, patch), '부스를 고쳤습니다.');
    },
    addBoothRectangle: (a, b) => {
      if (!overlay) return;
      const edit = addBoothFromRectangle(overlay, a, b);
      if (run(edit, '부스를 더했습니다. 이름·종류를 정해 주세요.') && edit.ok) {
        setSelection({ kind: 'booth', id: edit.overlay.booths[edit.overlay.booths.length - 1]!.id });
      }
    },
    moveSelectedBooth: (eastM, northM) => {
      if (!overlay || selection?.kind !== 'booth') return;
      run(moveBooth(overlay, selection.id, eastM, northM));
    },
    moveSelectedBy: (dLng, dLat) => {
      if (!overlay || selection?.kind !== 'booth') return;
      const lat = overlay.booths.find((b) => b.id === selection.id)?.polygon[0]?.[1] ?? 37.5572;
      run(moveBooth(overlay, selection.id, dLng * 111320 * Math.cos((lat * Math.PI) / 180), dLat * 110574));
    },
    deleteBooth: (boothId) => {
      if (overlay && run(removeBooth(overlay, boothId), '부스를 지웠습니다.')) setSelection(null);
    },
    markReviewed: () => {
      if (!overlay) return;
      apply(markReviewed(overlay), '초안 확인을 마쳤습니다. 이제 저장하면 앱에 그대로 내보낼 수 있습니다.');
    },
    applyDraft: (draft, warnings, confirm) => {
      if (overlay && dirty && !confirm('사진에서 만든 초안으로 지금 편집을 바꿀까요? 지금 고친 내용은 되돌리기로만 돌아옵니다.')) return;
      apply(draft, `사진에서 초안을 만들었습니다(대기열 ${draft.queues.length} · 부스 ${draft.booths.length}). 지도에서 고쳐 주세요.`);
      setDraftWarnings(warnings);
      setSelection(null);
    },
    startNew: () => {
      if (!confirmNew()) return;
      apply(newFestivalOverlay(session.campusId, session.meta.name ? `${session.meta.name} 축제 오버레이` : null), '빈 축제 오버레이를 만들었습니다. 게이트를 먼저 더해 주세요.');
    },
    fileText: () => {
      if (!overlay) return null;
      if (problems.length > 0) return { error: `축제 오버레이에 고칠 문제가 ${problems.length}개 있습니다. ${problems[0]}` };
      const text = festivalSaveText(overlay);
      // 쓰기 직전에 파일 모양 그대로 한 번 더 검사한다(스키마 + 뜻).
      const check = readFestivalOverlay(text);
      if (!check.overlay) return { error: `축제 오버레이를 저장할 수 없습니다. ${check.problems[0] ?? ''}` };
      return { path: FESTIVAL_OVERLAY_FILE, text };
    },
    markSaved: () => {
      if (!overlay) return;
      const stamped = { ...overlay, updated_at: new Date().toISOString().slice(0, 10) };
      setOverlay(stamped);
      setSavedText(festivalCanonical(stamped));
    },
    boothIds,
    toggleBoothPick: (boothId) => setSelection((current) => toggleBooth(current, boothId)),
    boxSelect: (a, b, add) => {
      if (!overlay) return;
      const next = boxSelectBooths(overlay, a, b, selection, add);
      setSelection(next);
      const n = selectedBoothIds(next).length;
      info(n > 0 ? `부스 ${n}개를 골랐습니다. 끌어 함께 옮기거나 오른쪽 카드에서 돌리기·정렬을 하세요.` : '상자 안에 부스가 없습니다.');
    },
    magnet,
    setMagnet,
    snapDrag: (ids, dLng, dLat) => (overlay && magnet ? snapMove(overlay, ids, dLng, dLat, snapTargetsFor(overlay, ids, buildingRings)) : [dLng, dLat]),
    moveBoothsBy: (dLng, dLat) => {
      if (overlay) run(moveBoothsBy(overlay, boothIds, dLng, dLat));
    },
    rotateBoothsBy: (angleDeg) => {
      if (overlay) run(rotateBoothsBy(overlay, boothIds, angleDeg));
    },
    setBoothsAngle: (angleDeg) => {
      if (overlay) run(setBoothsAngle(overlay, boothIds, angleDeg), `각도를 ${Math.round(angleDeg * 10) / 10}°로 맞췄습니다.`);
    },
    resizeBooths: (widthM, depthM) => {
      if (overlay) run(resizeBoothsTo(overlay, boothIds, widthM, depthM), '크기를 바꿨습니다.');
    },
    alignBooths: (gapM) => {
      if (overlay) run(alignBoothsIn(overlay, boothIds, gapM), `부스 ${boothIds.length}개를 ${gapM} m 간격으로 정렬했습니다.`);
    },
    snapBoothsAngle: () => {
      if (!overlay) return;
      const delta = snapRotation(overlay, boothIds, buildingRings);
      if (delta === null || Math.abs(delta) < 1e-3) { info('맞출 이웃 부스·건물 벽 방향이 4° 안에 없습니다.'); return; }
      run(rotateBoothsBy(overlay, boothIds, delta), `이웃 방향에 맞춰 ${Math.round(delta * 10) / 10}° 돌렸습니다.`);
    },
    deleteBooths: () => {
      if (overlay && run(removeBooths(overlay, boothIds), `부스 ${boothIds.length}개를 지웠습니다.`)) setSelection(null);
    },
    addPlace: (label, position) => {
      if (overlay) run(addPlace(overlay, label, position), `축제 장소 "${label.trim()}"을(를) 더했습니다. 앱 축제 탭의 무대 길찾기가 이 이름으로 찾습니다.`);
    },
    updatePlace: (placeId, patch) => {
      if (overlay) run(setPlace(overlay, placeId, patch), '축제 장소를 고쳤습니다.');
    },
    deletePlace: (placeId) => {
      if (overlay) run(removePlace(overlay, placeId), '축제 장소를 지웠습니다.');
    },
    addPhotoBooths: (polygons, zone) => {
      if (!overlay) return;
      const { edit, ids } = addBoothPolygons(overlay, polygons, zone);
      if (run(edit, `사진에서 부스 ${ids.length}개를 놓았습니다. 고른 채로 끌어 옮기거나 돌려 맞춰 주세요.`)) setSelection(selectionOfBooths(ids));
    },
  };

  function confirmNew(): boolean {
    return !dirty || confirm('저장하지 않은 축제 오버레이 편집이 있습니다. 새로 시작하면 사라집니다. 계속할까요?');
  }
}
