// 매핑 > 파일 칸의 「현장 사진 매핑 올리기(zip)」: 현장 조사 앱이 내보낸 zip(survey.json + photos/*)을 골라
// 미리보기(사진 수·매칭된 지점·경고)를 보고, "서버에 올리기"를 눌러야 campus-photos 버킷과 campus_photos 표에 올린다.
// PC 터미널 스크립트(supabase/photo-pipeline)와 같은 id·경로 규칙이라, 둘 중 어느 쪽으로 올려도 같은 사진은 한 줄이다.
import { useRef, useState } from 'react';
import { formatBytes } from '../lib/campusFiles.ts';
import { supabase } from '../lib/supabase.ts';
import {
  DecodeError,
  loadExistingRows,
  loadServerNodeIndex,
  openSurveyZip,
  uploadOne,
} from '../lib/surveyPhotoUpload.ts';
import {
  buildPreview,
  countDecisions,
  decideAll,
  decisionWarnings,
  HEIC_HINT,
  sha256Hex,
  uploadErrorMessage,
  type ExistingMode,
  type ExistingRow,
  type Preview,
  type ZipSurvey,
} from '../lib/surveyPhotos.ts';

interface Loaded {
  fileName: string;
  fileSize: number;
  surveys: ZipSurvey[];
  preview: Preview;
  existing: ExistingRow[];
}

interface Result {
  uploaded: number;
  replaced: number;
  skipped: number;
  failed: { path: string; reason: string }[];
  heicFailed: number;
  warnings: string[];
}

type Busy = 'read' | 'upload' | null;

export function SurveyPhotosPanel({ campusId }: { campusId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<ExistingMode>('keep');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const items = loaded ? decideAll(loaded.preview.photos, loaded.existing, mode) : [];
  const counts = countDecisions(items);
  const toSend = counts.upload + counts.replace;
  const warnings = loaded ? [...loaded.preview.warnings, ...decisionWarnings(items)] : [];

  const onPick = async (file: File | null) => {
    setError(null);
    setResult(null);
    setLoaded(null);
    setProgress(null);
    if (!file) return;
    setBusy('read');
    try {
      const opened = await openSurveyZip(file);
      if ('error' in opened) {
        setError(opened.error);
        return;
      }
      const [nodes, existing] = await Promise.all([loadServerNodeIndex(supabase, campusId), loadExistingRows(supabase, campusId)]);
      const preview = await buildPreview(opened.surveys, nodes, campusId, sha256Hex);
      if (nodes.size === 0) preview.warnings.unshift('서버에 지도가 아직 없어 모든 사진의 건물·층을 비워 둡니다. 위에서 지도를 먼저 올리는 것을 권합니다.');
      setLoaded({ fileName: file.name, fileSize: file.size, surveys: opened.surveys, preview, existing });
    } catch (e) {
      setError(e instanceof Error ? e.message : uploadErrorMessage(e as { message?: string }));
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  };

  const upload = async () => {
    if (!loaded || toSend === 0) return;
    if (!window.confirm(`사진 ${toSend}장(새 사진 ${counts.upload}장, 덮어쓰기 ${counts.replace}장)을 서버에 올릴까요? 앱에는 바로 보입니다.`)) return;
    setBusy('upload');
    setError(null);
    setResult(null);
    const bytesOf = new Map<string, Uint8Array>();
    for (const s of loaded.surveys) for (const [p, b] of s.photos) bytesOf.set(`${s.id}\u0000${p}`, b);
    const todo = items.filter((i) => i.decision.action !== 'skip');
    const r: Result = { uploaded: 0, replaced: 0, skipped: items.length - todo.length, failed: [], heicFailed: 0, warnings: [] };
    setProgress({ done: 0, total: todo.length });
    for (const [n, item] of todo.entries()) {
      const where = `${item.photo.surveyId}/${item.photo.photoPath}`;
      try {
        const out = await uploadOne(supabase, item, bytesOf.get(`${item.photo.surveyId}\u0000${item.photo.photoPath}`)!);
        if (item.decision.action === 'replace') r.replaced++;
        else r.uploaded++;
        if (out.warning) r.warnings.push(out.warning);
      } catch (e) {
        if (e instanceof DecodeError && item.photo.heic) {
          r.heicFailed++;
          r.failed.push({ path: where, reason: 'HEIC 사진을 이 브라우저에서 열지 못했습니다' });
        } else {
          r.failed.push({ path: where, reason: e instanceof Error ? e.message : uploadErrorMessage(e as { message?: string }) });
        }
      }
      setProgress({ done: n + 1, total: todo.length });
    }
    setResult(r);
    setBusy(null);
    // 서버 상태가 바뀌었으니 다시 올리기를 막기 위해 행을 새로 읽어 미리보기를 갱신한다.
    try {
      const existing = await loadExistingRows(supabase, campusId);
      setLoaded((prev) => (prev ? { ...prev, existing } : prev));
    } catch {
      // 갱신에 실패해도 결과는 그대로 보여 준다. 다시 올려도 같은 사진은 건너뛴다.
    }
  };

  const reset = () => {
    setLoaded(null);
    setResult(null);
    setError(null);
    setProgress(null);
    setMode('keep');
  };

  const p = loaded?.preview;
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>현장 사진 매핑 올리기(zip)</h2>
        <label className={`file-pick${busy !== null ? ' disabled' : ''}`}>
          <input ref={input} type="file" accept=".zip,application/zip" disabled={busy !== null} onChange={(e) => void onPick(e.target.files?.[0] ?? null)} />
          {busy === 'read' ? '읽는 중…' : 'zip 선택'}
        </label>
      </div>
      <p className="hint">
        현장 조사 앱에서 내보낸 zip(<code>survey.json</code> + <code>photos/</code>)을 고르세요. 사진은 브라우저에서 WebP(긴 변 1280px·128px)로 줄여
        <code> campus-photos</code>에 올리고 <code>campus_photos</code> 표에 등록합니다. 고른 직후에는 서버로 보내지 않고, 아래 미리보기를 보고
        "서버에 올리기"를 눌러야 올라갑니다. 이미 올린 사진(같은 내용)은 다시 올려도 건너뜁니다.
      </p>
      {error && <p className="status error">{error}</p>}
      {loaded && p && (
        <div className="compare">
          <p className="muted">
            고른 파일: <code>{loaded.fileName}</code> · {formatBytes(loaded.fileSize)} · 조사 {p.surveys.length}개({p.surveys.join(', ')})
          </p>
          <ul className="photo-summary">
            <li>survey.json에 적힌 사진 <b>{p.listed}장</b> · 올릴 수 있는 사진 <b>{p.photos.length}장</b></li>
            <li>지점 <b>{p.nodes}곳</b> 중 서버 지도와 매칭 <b>{p.matchedNodes}곳</b>{p.unmatchedNodes.length > 0 ? ` · 지도에 없음 ${p.unmatchedNodes.length}곳` : ''}</li>
            <li>
              새 사진 <b>{counts.upload}장</b> · 이미 같은 사진(건너뜀) {counts.same}장
              {counts.kept + counts.replace > 0 && <> · 같은 id에 다른 사진 {counts.kept + counts.replace}장({mode === 'overwrite' ? '덮어씀' : '서버 것 유지'})</>}
              {counts.duplicate > 0 && <> · 중복이라 건너뜀 {counts.duplicate}장</>}
            </li>
            {p.heic > 0 && <li>HEIC 사진 {p.heic}장</li>}
          </ul>
          {counts.kept + counts.replace > 0 && (
            <fieldset className="mode-pick" disabled={busy !== null}>
              <legend>서버에 같은 id의 다른 사진이 있을 때({counts.kept + counts.replace}장)</legend>
              <label className="check-line">
                <input type="radio" name="existing-mode" checked={mode === 'keep'} onChange={() => setMode('keep')} />
                서버 사진을 그대로 두고 zip 사진은 건너뜁니다(기본)
              </label>
              <label className="check-line">
                <input type="radio" name="existing-mode" checked={mode === 'overwrite'} onChange={() => setMode('overwrite')} />
                zip 사진으로 덮어씁니다(옛 파일은 지웁니다)
              </label>
            </fieldset>
          )}
          <Lines title="경고·건너뛸 항목" lines={warnings} tone="change" open={warnings.length > 0} />
          <Lines title="지도에 없는 지점" lines={p.unmatchedNodes} />
          <Lines title="survey.json에 없는 사진 파일(올리지 않음)" lines={p.unlisted} />
          {progress && (
            <div className="progress">
              <progress value={progress.done} max={Math.max(1, progress.total)} />
              <span>{progress.done} / {progress.total}</span>
            </div>
          )}
          {result && (
            <>
              <p className={`status ${result.failed.length > 0 ? 'error' : 'ok'}`}>
                끝났습니다: 새로 올림 {result.uploaded}장 · 덮어씀 {result.replaced}장 · 건너뜀 {result.skipped}장 · 실패 {result.failed.length}장
              </p>
              {result.heicFailed > 0 && <p className="status error">{HEIC_HINT}</p>}
              <Lines title="실패한 사진" lines={result.failed.map((f) => `${f.path} — ${f.reason}`)} tone="remove" open />
              <Lines title="알림" lines={result.warnings} tone="change" open />
            </>
          )}
          <div className="actions">
            <button className="primary" onClick={() => void upload()} disabled={busy !== null || toSend === 0}>
              {busy === 'upload' ? '올리는 중…' : toSend === 0 ? '올릴 사진이 없습니다' : `서버에 올리기(${toSend}장)`}
            </button>
            <button onClick={reset} disabled={busy !== null}>{result ? '닫기' : '취소'}</button>
          </div>
        </div>
      )}
    </section>
  );
}

function Lines({ title, lines, tone, open = false }: { title: string; lines: string[]; tone?: 'change' | 'remove'; open?: boolean }) {
  if (lines.length === 0) return null;
  return (
    <details className={`file-group${tone ? ` ${tone}` : ''}`} open={open}>
      <summary>{title} {lines.length}개</summary>
      <ul>
        {lines.map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}
      </ul>
    </details>
  );
}
