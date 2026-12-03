import type { ReactNode } from 'react';
import { basemaps, type BasemapId } from '../map/basemaps.ts';
import { OPERATIONS, TOOLBAR_GROUPS, TOOLS, toolBlocked, toolDef, tooltip, type OperationId, type Tool } from './registry.ts';
import { TOOL_OPTIONS } from './ToolOptions.tsx';
import type { UiState } from './ui-state.ts';

/** What an operation button needs to know right now. Its name, key and description come from the registry. */
export interface OperationState {
  /** Korean reason shown in the tooltip, or false when it can run. */
  blocked: string | false;
  /** How many things it would act on, shown next to the name. */
  count?: number;
}

interface Props {
  ui: UiState;
  operations: Record<OperationId, OperationState>;
  /** Form of the active tool when it keeps its own state (강의실 자동 연결). */
  toolForm?: ReactNode;
  campusName: string;
  canSave: boolean;
  saving: boolean;
  onTool: (tool: Tool) => void;
  onOperation: (id: OperationId) => void;
  onChange: (patch: Partial<UiState>) => void;
  onSave: () => void;
  onHelp: () => void;
  /** 축제 오버레이 토글(ON일 때만 지도에 게이트·대기열·부스가 보이고 편집된다). */
  festivalOn: boolean;
  /** 저장하지 않은 축제 오버레이 편집이 있다(버튼에 점을 찍어 알린다). */
  festivalDirty: boolean;
  onFestival: () => void;
}


export function Toolbar({ ui, operations, toolForm, campusName, canSave, saving, onTool, onOperation, onChange, onSave, onHelp, festivalOn, festivalDirty, onFestival }: Props) {
  const Options = TOOL_OPTIONS[ui.tool];
  const section = (group: (typeof TOOLBAR_GROUPS)[number]) => (
          <section key={group.id} className="toolbar-section" data-group={group.id} role="group" aria-labelledby={`toolbar-${group.id}`}>
            <span className="toolbar-caption" id={`toolbar-${group.id}`}>{group.label}</span>
            <div className="toolbar-group">
              {TOOLS.filter((t) => t.group === group.id).map((t) => {
                const blocked = toolBlocked(t.id, ui.scope);
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="tool"
                    data-tool={t.id}
                    aria-pressed={ui.tool === t.id}
                    aria-keyshortcuts={t.key}
                    disabled={blocked !== false}
                    title={tooltip(t, blocked)}
                    onClick={() => onTool(t.id)}
                  >
                    {t.label}
                  </button>
                );
              })}
              {OPERATIONS.filter((o) => o.group === group.id && o.id !== 'undo' && o.id !== 'redo').map((o) => {
                const { blocked, count } = operations[o.id];
                return (
                  <button
                    key={o.id}
                    type="button"
                    className="tool op"
                    data-op={o.id}
                    aria-disabled={blocked !== false}
                    aria-keyshortcuts={o.key?.replace('Ctrl', 'Control')}
                    title={tooltip(o, blocked)}
                    onClick={() => onOperation(o.id)}
                  >
                    {count ? `${o.label} (${count})` : o.label}
                  </button>
                );
              })}
            </div>
          </section>
        );
  return (
    <header className="toolbar">
      <div className="toolbar-main">
        <div className="toolbar-row toolbar-row-draw">
          <h1 className="brand">
            캠포 편집기 <span className="brand-campus">{campusName}</span>
          </h1>
          {section(TOOLBAR_GROUPS[0])}
        </div>
        <div className="toolbar-row toolbar-row-ops">
          {TOOLBAR_GROUPS.slice(1).map(section)}
        <div className="toolbar-end">
          <button
            type="button"
            className="festival-toggle"
            aria-pressed={festivalOn}
            aria-label={festivalOn ? '축제 오버레이 편집 켜짐' : '축제 오버레이 편집 꺼짐'}
            title={festivalOn
              ? '축제 오버레이를 끕니다. 게이트·대기열·부스가 지도에서 사라지고 평소 지도 편집으로 돌아갑니다.'
              : '축제 기간에만 보이는 게이트·대기열 줄·부스 블록을 지도에 보이고 편집합니다.'}
            onClick={onFestival}
          >
            축제{festivalOn ? ' 켜짐' : ' 꺼짐'}{festivalDirty && <span className="festival-dot" aria-hidden="true" />}
          </button>
          <label className="basemap" title="따라 그릴 배경 지도를 고릅니다.">
            배경
            <select value={ui.basemap} onChange={(e) => onChange({ basemap: e.target.value as BasemapId })}>
              {basemaps().map((b) => (
                <option key={b.id} value={b.id} disabled={!b.source} title={b.unavailableReason}>
                  {b.label}{b.source ? '' : ' (API 키 필요)'}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="help-button" onClick={onHelp} title="도구와 단축키 목록을 엽니다 (?)" aria-keyshortcuts="?">도움말</button>
          <button
            type="button"
            className="save"
            onClick={onSave}
            disabled={!canSave || saving}
            title={canSave ? '바뀐 내용을 data/ 폴더의 파일에 씁니다 (Ctrl+S)' : '저장할 변경이 없습니다 (Ctrl+S)'}
            aria-keyshortcuts="Control+S"
          >
            {saving ? '저장하는 중…' : '저장'}
          </button>
        </div>
        </div>
      </div>

      {/* Fixed-height row: the active tool's options, its form, or its hint. Its height never changes, so the map never jumps under the cursor. */}
      <div className="toolbar-options">
        <span className="toolbar-active">{toolDef(ui.tool).label}</span>
        {Options ? <Options ui={ui} onChange={onChange} /> : toolForm ?? <p className="tool-hint">{toolDef(ui.tool).hint}</p>}
      </div>
    </header>
  );
}
