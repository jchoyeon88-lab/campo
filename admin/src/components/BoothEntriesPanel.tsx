// 축제 화면 > 「부스 날짜별 정보」: 축제 지도(매핑 > 지도 편집, 축제 켜기)에서 그린 부스 블록마다
// 모든 날에 쓰는 기본 제목·상세(글 문단 + 사진 여러 장)를 적고, 날마다 "같음 / 다르게 / 운영 안 함"을 고른다.
// 앱은 지도에서 부스를 누르면 이 내용을 날짜 칩과 함께 보여 준다. 사진은 브라우저에서 WebP로 줄여 festival-booth-photos 버킷에 올린다.
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.ts';
import { sha256Hex, uploadErrorMessage, WEBP } from '../lib/surveyPhotos.ts';
import { variant } from '../lib/surveyPhotoUpload.ts';
import {
  BOOTH_PHOTO,
  BOOTH_PHOTO_BUCKET,
  BOOTH_TABLE,
  FESTIVAL_MAP_CAMPUS_ID,
  OVERLAY_PATH,
  blocksOf,
  boothPhotoPath,
  boothStatus,
  boothsFromOverlayText,
  dayLabels,
  draftFromRows,
  draftWarnings,
  moveBlock,
  planSave,
  removeAt,
  type BoothBlock,
  type BoothDraft,
  type BoothEntryRow,
  type DayMode,
  type EntryDraft,
  type OverlayBooth,
} from '../lib/boothEntries.ts';

interface DayRow { id: string; day_date: string; sort_order?: number }

const errText = (e: unknown) => (e instanceof Error ? e.message : uploadErrorMessage(e as { message?: string }));

function rowsOf(data: unknown[] | null): BoothEntryRow[] {
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: String(row['id']), festival_id: String(row['festival_id']), booth_key: String(row['booth_key']),
      day_id: row['day_id'] === null ? null : String(row['day_id']), closed: row['closed'] === true,
      title: typeof row['title'] === 'string' ? row['title'] : null, body: blocksOf(row['body']), is_published: row['is_published'] === true,
    };
  });
}

/** 사진 파일 → 긴 변 1600px WebP → 버킷 → 공개 주소 블록. */
async function uploadBoothPhoto(festivalId: string, boothKey: string, file: File): Promise<BoothBlock> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`${file.name}: 이 브라우저가 사진을 열지 못했습니다(HEIC라면 JPG로 바꿔 올려 주세요).`);
  }
  try {
    const blob = await variant(bitmap, BOOTH_PHOTO);
    const scale = Math.min(1, BOOTH_PHOTO.size / Math.max(bitmap.width, bitmap.height));
    const path = boothPhotoPath(festivalId, boothKey, await sha256Hex(new Uint8Array(await blob.arrayBuffer())));
    const { error } = await supabase.storage.from(BOOTH_PHOTO_BUCKET).upload(path, blob, { contentType: WEBP, upsert: true, cacheControl: '31536000' });
    if (error) throw new Error(uploadErrorMessage(error));
    const url = supabase.storage.from(BOOTH_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
    return { type: 'image', url, width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale), caption: null };
  } finally {
    bitmap.close();
  }
}

export function BoothEntriesPanel({ festivalId, festivalName }: { festivalId: string; festivalName: string }) {
  const [booths, setBooths] = useState<OverlayBooth[] | null>(null);
  const [days, setDays] = useState<DayRow[]>([]);
  const [rows, setRows] = useState<BoothEntryRow[]>([]);
  const [boothKey, setBoothKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<BoothDraft | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const chips = useMemo(() => dayLabels(days), [days]);
  const labelOf = useMemo(() => Object.fromEntries(chips.map((c) => [c.id, `${c.label}(${c.date})`])), [chips]);

  const load = async () => {
    setBusy('불러오는 중…');
    setError(null);
    try {
      const [overlay, dayRes, entryRes] = await Promise.all([
        supabase.from('campus_map_files').select('text').eq('campus_id', FESTIVAL_MAP_CAMPUS_ID).eq('path', OVERLAY_PATH).maybeSingle(),
        supabase.from('festival_days').select('id,day_date,sort_order').eq('festival_id', festivalId),
        supabase.from(BOOTH_TABLE).select('*').eq('festival_id', festivalId),
      ]);
      if (overlay.error) throw new Error(uploadErrorMessage(overlay.error));
      if (dayRes.error) throw new Error(uploadErrorMessage(dayRes.error));
      if (entryRes.error) throw new Error(`부스 정보 표를 읽지 못했습니다. supabase/migrations/0009_festival_booth_entries.sql을 먼저 실행해 주세요. (${uploadErrorMessage(entryRes.error)})`);
      setBooths(boothsFromOverlayText((overlay.data as { text?: string } | null)?.text ?? null));
      setDays((dayRes.data ?? []) as DayRow[]);
      setRows(rowsOf(entryRes.data));
    } catch (e) {
      setError(errText(e));
      setBooths((b) => b ?? []);
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => { setBoothKey(null); setDraft(null); void load(); }, [festivalId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (key: string) => {
    setBoothKey(key);
    setDraft(draftFromRows(rows, key, chips.map((c) => c.id)));
    setStatus(null);
    setError(null);
  };

  const save = async () => {
    if (!draft) return;
    const plan = planSave(festivalId, draft, rows);
    setBusy('저장하는 중…');
    setError(null);
    setStatus(null);
    try {
      if (plan.remove.length > 0) {
        const { error: e } = await supabase.from(BOOTH_TABLE).delete().in('id', plan.remove);
        if (e) throw new Error(uploadErrorMessage(e));
      }
      for (const row of plan.update) {
        const { id, ...rest } = row;
        const { error: e } = await supabase.from(BOOTH_TABLE).update(rest).eq('id', id);
        if (e) throw new Error(uploadErrorMessage(e));
      }
      if (plan.insert.length > 0) {
        const { error: e } = await supabase.from(BOOTH_TABLE).insert(plan.insert);
        if (e) throw new Error(uploadErrorMessage(e));
      }
      const { data, error: e } = await supabase.from(BOOTH_TABLE).select('*').eq('festival_id', festivalId);
      if (e) throw new Error(uploadErrorMessage(e));
      const fresh = rowsOf(data);
      setRows(fresh);
      setDraft(draftFromRows(fresh, draft.boothKey, chips.map((c) => c.id)));
      setStatus(`저장했습니다(넣음 ${plan.insert.length} · 고침 ${plan.update.length} · 지움 ${plan.remove.length}).${draft.published ? ' 축제가 공개 중이면 앱에 바로 보입니다.' : ' 비공개라 앱에는 보이지 않습니다.'}`);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const addPhotos = async (files: FileList | null, apply: (blocks: BoothBlock[]) => void) => {
    if (!files || files.length === 0 || !draft) return;
    setError(null);
    const added: BoothBlock[] = [];
    const failed: string[] = [];
    for (const [i, file] of [...files].entries()) {
      setBusy(`사진 올리는 중… ${i + 1}/${files.length}`);
      try { added.push(await uploadBoothPhoto(festivalId, draft.boothKey, file)); } catch (e) { failed.push(errText(e)); }
    }
    setBusy(null);
    if (added.length > 0) apply(added);
    if (failed.length > 0) setError(failed.join('\n'));
  };

  const shown = (booths ?? []).filter((b) => !filter.trim() || `${b.label} ${b.zone ?? ''} ${b.id}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const warnings = draft ? draftWarnings(draft, labelOf) : [];
  const setBase = (base: EntryDraft) => setDraft((d) => (d ? { ...d, base } : d));
  const setDay = (dayId: string, next: Partial<{ mode: DayMode } & EntryDraft>) =>
    setDraft((d) => (d ? { ...d, days: { ...d.days, [dayId]: { ...d.days[dayId]!, ...next } } } : d));

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>부스 날짜별 정보 · {festivalName}</h2>
        <button onClick={() => void load()} disabled={busy !== null}>다시 읽기</button>
      </div>
      <p className="hint">
        매핑 › 지도 편집에서 축제를 켜고 그린 <b>부스 블록</b>마다 제목과 상세(글·사진)를 적습니다. 기본값은 모든 축제 날짜에 같이 쓰고,
        날마다 <b>다르게</b>(그날만 덮어쓰기)나 <b>운영 안 함</b>을 고를 수 있습니다. 앱에서 축제를 켜고 부스를 누르면 날짜 칩과 함께 보입니다.
      </p>
      {busy && <p className="muted">{busy}</p>}
      {error && <p className="status error" style={{ whiteSpace: 'pre-line' }}>{error}</p>}
      {status && <p className="status ok">{status}</p>}
      {booths !== null && booths.length === 0 && !error && (
        <p className="status error">서버 축제 지도({FESTIVAL_MAP_CAMPUS_ID})의 {OVERLAY_PATH}에 부스 블록이 없습니다. 매핑 › 지도 편집에서 축제를 켜고 부스를 먼저 그려 주세요.</p>
      )}
      {chips.length === 0 && booths !== null && booths.length > 0 && <p className="muted">이 축제에 날짜가 없어 기본값만 적을 수 있습니다. 위에서 날짜를 먼저 넣으면 날짜별로 다르게 적을 수 있습니다.</p>}
      {booths !== null && booths.length > 0 && (
        <div className="booth-entries">
          <div className="booth-list">
            <input type="search" placeholder="부스 이름·번호·구역 찾기" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <ul>
              {shown.map((b) => (
                <li key={b.id}>
                  <button className={b.id === boothKey ? 'selected' : ''} onClick={() => pick(b.id)} disabled={busy !== null}>
                    <span>{b.label}{b.zone ? ` · ${b.zone}` : ''}</span>
                    <small>{boothStatus(rows, b.id)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {draft && (
            <div className="booth-editor">
              <h3>{booths.find((b) => b.id === boothKey)?.label ?? boothKey} <small className="muted">({boothKey})</small></h3>
              <label className="check-line">
                <input type="checkbox" checked={draft.published} onChange={(e) => setDraft({ ...draft, published: e.target.checked })} />
                앱에 공개(축제가 공개 중일 때)
              </label>
              <fieldset>
                <legend>모든 날 기본값</legend>
                <EntryEditor value={draft.base} onChange={setBase} disabled={busy !== null} onPhotos={(files) => void addPhotos(files, (blocks) => setDraft((d) => (d ? { ...d, base: { ...d.base, body: [...d.base.body, ...blocks] } } : d)))} />
              </fieldset>
              {chips.map((chip) => {
                const day = draft.days[chip.id] ?? { mode: 'same' as DayMode, title: '', body: [] };
                return (
                  <fieldset key={chip.id}>
                    <legend>{chip.label} · {chip.date}</legend>
                    <div className="mode-row">
                      {(['same', 'override', 'closed'] as const).map((m) => (
                        <label key={m} className="check-line">
                          <input type="radio" name={`mode-${chip.id}`} checked={day.mode === m} onChange={() => setDay(chip.id, { mode: m })} />
                          {m === 'same' ? '기본값과 같음' : m === 'override' ? '이날만 다르게' : '이날 운영 안 함'}
                        </label>
                      ))}
                    </div>
                    {day.mode === 'override' && (
                      <EntryEditor value={day} onChange={(v) => setDay(chip.id, v)} disabled={busy !== null}
                        titlePlaceholder="비우면 기본 제목" bodyHint="상세를 비우면 기본 상세를 씁니다."
                        onPhotos={(files) => void addPhotos(files, (blocks) => setDraft((d) => (d ? { ...d, days: { ...d.days, [chip.id]: { ...d.days[chip.id]!, body: [...d.days[chip.id]!.body, ...blocks] } } } : d)))} />
                    )}
                  </fieldset>
                );
              })}
              {warnings.length > 0 && <ul className="warn-list">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              <div className="actions">
                <button className="primary" onClick={() => void save()} disabled={busy !== null}>저장</button>
                <button onClick={() => pick(draft.boothKey)} disabled={busy !== null}>되돌리기</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** 제목 + 블로그 블록(글 문단·사진) 편집. 블록은 위·아래로 옮기거나 지운다. */
function EntryEditor({ value, onChange, onPhotos, disabled, titlePlaceholder = '예: 축구 유니폼 판매', bodyHint }: {
  value: EntryDraft; onChange: (v: EntryDraft) => void; onPhotos: (files: FileList | null) => void; disabled: boolean; titlePlaceholder?: string; bodyHint?: string;
}) {
  const setBody = (body: BoothBlock[]) => onChange({ ...value, body });
  return (
    <div className="entry-editor">
      <label>
        제목
        <input type="text" value={value.title} maxLength={120} placeholder={titlePlaceholder} onChange={(e) => onChange({ ...value, title: e.target.value })} disabled={disabled} />
      </label>
      {bodyHint && <p className="muted">{bodyHint}</p>}
      <ol className="blocks">
        {value.body.map((b, i) => (
          <li key={i} className="block">
            {b.type === 'text'
              ? <textarea rows={4} value={b.text} placeholder="글 문단" onChange={(e) => setBody(value.body.map((x, j) => (j === i ? { type: 'text', text: e.target.value } : x)))} disabled={disabled} />
              : <div className="block-image">
                <img src={b.url} alt={b.caption ?? '부스 사진'} />
                <input type="text" value={b.caption ?? ''} placeholder="사진 설명(선택)" onChange={(e) => setBody(value.body.map((x, j) => (j === i && x.type === 'image' ? { ...x, caption: e.target.value } : x)))} disabled={disabled} />
              </div>}
            <div className="block-tools">
              <button onClick={() => setBody(moveBlock(value.body, i, -1))} disabled={disabled || i === 0} title="위로">↑</button>
              <button onClick={() => setBody(moveBlock(value.body, i, 1))} disabled={disabled || i === value.body.length - 1} title="아래로">↓</button>
              <button onClick={() => setBody(removeAt(value.body, i))} disabled={disabled} title="지우기">지우기</button>
            </div>
          </li>
        ))}
      </ol>
      <div className="actions">
        <button onClick={() => setBody([...value.body, { type: 'text', text: '' }])} disabled={disabled}>+ 글 문단</button>
        <label className={`file-pick${disabled ? ' disabled' : ''}`}>
          <input type="file" accept="image/*" multiple disabled={disabled} onChange={(e) => { onPhotos(e.target.files); e.target.value = ''; }} />
          + 사진(여러 장)
        </label>
      </div>
    </div>
  );
}
