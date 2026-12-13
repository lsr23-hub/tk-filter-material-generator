import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock,
  Delete,
  Eraser,
  Lock,
  Sparkles,
  Square,
  Trash2,
  Type,
  Wand2
} from 'lucide-react';
import {
  eventsToDsl,
  EXAMPLE_SEQUENCE,
  formatEventChipLabel,
  formatSeconds,
  formatTimecode,
  removeEventAtIndex,
  removeLastToken,
  reorderTimelineEvents,
  sanitizeNameLetters,
  smartAddPause
} from '../core/sequenceDsl.ts';
import type { DslParseResult, TimelineEvent } from '../core/types.ts';

interface SequenceEditorProps {
  sequenceText: string;
  middleEvents: TimelineEvent[];
  parseResult: DslParseResult;
  leadPauseSec: number;
  tailPauseSec: number;
  defaultKeyDuration: number;
  isRecording: boolean;
  isPickingKey: boolean;
  recordCountdown: number | null;
  recordingElapsedSec: number;
  onSequenceChange: (next: string) => void;
  onLeadPauseChange: (sec: number) => void;
  onTailPauseChange: (sec: number) => void;
  onDefaultKeyDurationChange: (dur: number) => void;
  onToggleRecording: () => void;
  onTogglePickKey: () => void;
  onAppendToken: (token: string) => void;
  onGenerateFromName: (name: string, includeOk: boolean) => void;
}

const KeycapAIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect
      x="1.5"
      y="1.5"
      width="13"
      height="13"
      rx="3"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <path
      d="M5.4 11.4L8 4.6L10.6 11.4M6.3 9.3H9.7"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface BookendPauseBlockProps {
  label: '片头' | '片尾';
  value: number;
  onChange: (val: number) => void;
}

const BookendPauseBlock: React.FC<BookendPauseBlockProps> = ({ label, value, onChange }) => {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitDraft = (raw: string) => {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(0, Math.min(30, Math.round(parsed * 100) / 100));
      onChange(clamped);
      setDraft(String(clamped));
    } else {
      setDraft(String(value));
    }
  };

  return (
    <div
      className="seq-block kind-bookend"
      title={`${label}固定停顿（不可删除，可修改时长）`}
    >
      <Lock size={11} style={{ opacity: 0.75 }} />
      <span>{label}</span>
      <input
        type="number"
        min={0}
        max={30}
        step={0.1}
        value={draft}
        aria-label={`${label}停顿时长`}
        className="bookend-input"
        onChange={(e) => {
          const v = e.target.value;
          setDraft(v);
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 30) {
            onChange(Math.round(parsed * 100) / 100);
          }
        }}
        onBlur={(e) => commitDraft(e.target.value)}
      />
      <span style={{ opacity: 0.7 }}>s</span>
    </div>
  );
};

function getBlockKindClass(ev: TimelineEvent): string {
  if (ev.type === 'pause') return 'kind-pause';
  if (ev.keyId === 'OK') return 'kind-ok';
  if (ev.keyId === 'BACK') return 'kind-back';
  return 'kind-letter';
}

export const SequenceEditor: React.FC<SequenceEditorProps> = ({
  sequenceText,
  middleEvents,
  parseResult,
  leadPauseSec,
  tailPauseSec,
  defaultKeyDuration,
  isRecording,
  isPickingKey,
  recordCountdown,
  recordingElapsedSec,
  onSequenceChange,
  onLeadPauseChange,
  onTailPauseChange,
  onDefaultKeyDurationChange,
  onToggleRecording,
  onTogglePickKey,
  onAppendToken,
  onGenerateFromName
}) => {
  const [nameInput, setNameInput] = useState('');
  const [includeOkOnGen, setIncludeOkOnGen] = useState(true);
  const [isSequenceCollapsed, setIsSequenceCollapsed] = useState(false);
  const [isEditingText, setIsEditingText] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [isDraggingOut, setIsDraggingOut] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    index: number;
    position: 'before' | 'after';
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sequenceCardRef = useRef<HTMLDivElement | null>(null);
  const isDraggingOutRef = useRef(false);
  const didHandleDropRef = useRef(false);
  const cancelledByEscRef = useRef(false);
  const noticeTimerRef = useRef<number | null>(null);

  const hasErrors = parseResult.errors.length > 0;
  const hasMiddleText = sequenceText.trim().length > 0;
  const isCountingDown = recordCountdown !== null;
  const busyRecording = isRecording || isCountingDown;
  const showTextMode = isEditingText || hasErrors;

  useEffect(() => {
    if (isEditingText && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [isEditingText]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const clearDragState = useCallback(() => {
    setDragIndex(null);
    setDropIndicator(null);
    setIsDraggingOut(false);
    isDraggingOutRef.current = false;
  }, []);

  const deleteDraggedBlock = useCallback(
    (idx: number) => {
      const target = middleEvents[idx];
      if (!target) return;
      const label = formatEventChipLabel(target);
      const remaining = removeEventAtIndex(middleEvents, idx);
      onSequenceChange(eventsToDsl(remaining));

      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      setDeletedNotice(`已删除「${label}」`);
      noticeTimerRef.current = window.setTimeout(() => {
        setDeletedNotice(null);
        noticeTimerRef.current = null;
      }, 2200);
    },
    [middleEvents, onSequenceChange]
  );

  // Detect dragging a block outside the sequence card to delete it
  useEffect(() => {
    if (dragIndex === null) return;

    const isOutsideCard = (clientX: number, clientY: number) => {
      const cardEl = sequenceCardRef.current;
      if (!cardEl) return false;
      const rect = cardEl.getBoundingClientRect();
      const pad = 6;
      return (
        clientX < rect.left - pad ||
        clientX > rect.right + pad ||
        clientY < rect.top - pad ||
        clientY > rect.bottom + pad
      );
    };

    const onWindowDragOver = (e: DragEvent) => {
      const outside = isOutsideCard(e.clientX, e.clientY);
      if (outside) {
        e.preventDefault();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = 'move';
        }
        if (!isDraggingOutRef.current) {
          isDraggingOutRef.current = true;
          setIsDraggingOut(true);
          setDropIndicator(null);
        }
      } else if (isDraggingOutRef.current) {
        isDraggingOutRef.current = false;
        setIsDraggingOut(false);
      }
    };

    const onWindowDrop = (e: DragEvent) => {
      if (!isDraggingOutRef.current) return;
      e.preventDefault();
      didHandleDropRef.current = true;
      deleteDraggedBlock(dragIndex);
      clearDragState();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelledByEscRef.current = true;
      }
    };

    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dragIndex, deleteDraggedBlock, clearDragState]);

  const draggingBlock = dragIndex !== null ? middleEvents[dragIndex] : null;
  const sanitizedLetters = sanitizeNameLetters(nameInput);

  return (
    <div className="tab-pane">
      {/* Quick name sequence generator */}
      <div className="card-block">
        <div className="card-block-header">
          <span>快速生成</span>
          {sanitizedLetters.length > 0 && (
            <span className="status-chip ok">
              将输入：{sanitizedLetters}
              {includeOkOnGen ? ' → OK' : ''}
            </span>
          )}
        </div>

        <input
          type="text"
          className="field-input"
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && sanitizedLetters.length > 0 && !busyRecording) {
              e.preventDefault();
              onGenerateFromName(nameInput, includeOkOnGen);
            }
          }}
          placeholder="输入英文姓名，如 ALEX / EMMA / LUCY..."
          spellCheck={false}
        />

        {nameInput.trim().length > 0 && sanitizedLetters.length === 0 && (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            悬浮键盘仅支持英文字母 A–Z
          </div>
        )}

        <div className="editor-actions-row">
          <label className={`pill-toggle ${includeOkOnGen ? 'active' : ''}`}>
            <input
              type="checkbox"
              checked={includeOkOnGen}
              onChange={(e) => setIncludeOkOnGen(e.target.checked)}
            />
            <span>末尾加 OK</span>
          </label>

          <button
            type="button"
            className="btn btn-primary"
            disabled={busyRecording || sanitizedLetters.length === 0}
            onClick={() => onGenerateFromName(nameInput, includeOkOnGen)}
          >
            <Wand2 size={13} /> 一键生成序列
          </button>
        </div>
      </div>

      {/* Compact single-line recording bar */}
      <div className={`mode-banner ${busyRecording ? 'recording' : ''}`}>
        <div style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}>
          <CircleDot size={15} color={busyRecording ? '#fe2c55' : '#25f4ee'} />
          <span>
            {isCountingDown
              ? `准备录制 ${recordCountdown}...`
              : isRecording
                ? `录制中 ${recordingElapsedSec.toFixed(2)}s`
                : '跟拍录制'}
          </span>
        </div>

        <button
          type="button"
          className={`btn ${busyRecording ? 'btn-danger' : 'btn-primary'}`}
          onClick={onToggleRecording}
        >
          {busyRecording ? <Square size={13} /> : <CircleDot size={13} />}
          {isCountingDown ? '取消' : isRecording ? '停止录制' : '开始录制'}
        </button>
      </div>

      {/* Sequence editor: Frameless Modular Blocks by default, T icon button opens Text Mode */}
      <div
        ref={sequenceCardRef}
        className={`card-block ${isDraggingOut ? 'card-deleting' : ''}`}
      >
        <div className="card-block-header">
          <button
            type="button"
            className="card-collapse-trigger"
            aria-expanded={!isSequenceCollapsed}
            title={isSequenceCollapsed ? '展开按键序列' : '收起按键序列'}
            onClick={() => setIsSequenceCollapsed((prev) => !prev)}
          >
            <span>按键序列</span>
            <ChevronRight size={14} className={`chevron-icon ${!isSequenceCollapsed ? 'expanded' : ''}`} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {hasErrors ? (
              <span className="status-chip error">
                <AlertTriangle size={12} /> {parseResult.errors.length} 处有误
              </span>
            ) : (
              <span className="status-chip ok">
                <CheckCircle2 size={12} /> {parseResult.keyEvents.length} 键 · {formatTimecode(parseResult.totalDuration)}
              </span>
            )}
            <button
              type="button"
              className={`btn btn-sm icon-only-btn ${showTextMode ? 'btn-cyan' : ''}`}
              title={showTextMode ? '返回模块模式' : '文本模式'}
              aria-label={showTextMode ? '返回模块模式' : '文本模式'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (isSequenceCollapsed) {
                  setIsSequenceCollapsed(false);
                  setIsEditingText(true);
                } else {
                  setIsEditingText((prev) => !prev);
                }
              }}
            >
              <Type size={14} />
            </button>
          </div>
        </div>

        {!isSequenceCollapsed && (
          <>
            {showTextMode ? (
          <>
            <div className="bookend-textmode-row">
              <BookendPauseBlock label="片头" value={leadPauseSec} onChange={onLeadPauseChange} />
              <BookendPauseBlock label="片尾" value={tailPauseSec} onChange={onTailPauseChange} />
            </div>
            <textarea
              ref={textareaRef}
              className={`dsl-textarea ${hasErrors ? 'has-error' : ''}`}
              value={sequenceText}
              onChange={(e) => onSequenceChange(e.target.value)}
              onBlur={() => setIsEditingText(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.currentTarget.blur();
                }
              }}
              placeholder="B0.5;Y0.5;pause1.0;OK0.5"
              spellCheck={false}
            />
          </>
        ) : (
          <div
            className="dsl-blocks-area"
            onDragOver={(e) => {
              if (dragIndex !== null) {
                e.preventDefault();
              }
            }}
            onDrop={(e) => {
              if (e.target !== e.currentTarget || dragIndex === null) return;
              e.preventDefault();
              didHandleDropRef.current = true;
              if (middleEvents.length > 0) {
                const reordered = reorderTimelineEvents(middleEvents, dragIndex, middleEvents.length - 1, 'after');
                if (reordered !== middleEvents) {
                  onSequenceChange(eventsToDsl(reordered));
                }
              }
              clearDragState();
            }}
          >
            <BookendPauseBlock label="片头" value={leadPauseSec} onChange={onLeadPauseChange} />

            {middleEvents.map((ev, idx) => {
              const isDragging = dragIndex === idx;
              const isDropBefore = dropIndicator?.index === idx && dropIndicator.position === 'before';
              const isDropAfter = dropIndicator?.index === idx && dropIndicator.position === 'after';
              return (
                <div
                  key={ev.id}
                  draggable
                  className={`seq-block ${getBlockKindClass(ev)} ${isDragging ? 'dragging' : ''} ${
                    isDropBefore ? 'drop-before' : ''
                  } ${isDropAfter ? 'drop-after' : ''}`}
                  title="拖动调整顺序；拖出框外松手删除"
                  onDragStart={(e) => {
                    didHandleDropRef.current = false;
                    cancelledByEscRef.current = false;
                    isDraggingOutRef.current = false;
                    setIsDraggingOut(false);
                    setDragIndex(idx);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(idx));
                  }}
                  onDragOver={(e) => {
                    if (dragIndex === null) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (isDraggingOutRef.current) {
                      isDraggingOutRef.current = false;
                      setIsDraggingOut(false);
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const position = e.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
                    if (dropIndicator?.index !== idx || dropIndicator.position !== position) {
                      setDropIndicator({ index: idx, position });
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragIndex === null) return;
                    didHandleDropRef.current = true;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const position = e.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
                    const reordered = reorderTimelineEvents(middleEvents, dragIndex, idx, position);
                    if (reordered !== middleEvents) {
                      onSequenceChange(eventsToDsl(reordered));
                    }
                    clearDragState();
                  }}
                  onDragEnd={() => {
                    if (
                      !didHandleDropRef.current &&
                      !cancelledByEscRef.current &&
                      isDraggingOutRef.current &&
                      dragIndex !== null
                    ) {
                      deleteDraggedBlock(dragIndex);
                    }
                    clearDragState();
                  }}
                >
                  {formatEventChipLabel(ev)}
                </div>
              );
            })}

            <BookendPauseBlock label="片尾" value={tailPauseSec} onChange={onTailPauseChange} />
          </div>
        )}

        {isDraggingOut && draggingBlock && (
          <div className="drag-delete-banner" role="status" aria-live="polite">
            <Trash2 size={13} />
            <span>松手删除「{formatEventChipLabel(draggingBlock)}」</span>
          </div>
        )}

        {!isDraggingOut && deletedNotice && (
          <div className="delete-toast-banner" role="status" aria-live="polite">
            <Trash2 size={13} />
            <span>{deletedNotice}</span>
          </div>
        )}

        {isPickingKey && (
          <div className="pick-key-banner" role="status" aria-live="polite">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <KeycapAIcon />
              <span>在键盘上按下对应字母</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={onTogglePickKey}>
              取消
            </button>
          </div>
        )}

        <div className="editor-actions-row">
          <div className="chip-row">
            <button
              type="button"
              className={`btn btn-sm ${isPickingKey ? 'btn-cyan' : ''}`}
              disabled={busyRecording}
              onClick={onTogglePickKey}
            >
              <KeycapAIcon /> 加按键
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyRecording}
              onClick={() => onSequenceChange(smartAddPause(sequenceText, 0.5))}
              title="插入 0.5s 停留，连续点击自动累加"
            >
              <Clock size={12} /> 加 0.5s 停留
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyRecording}
              onClick={() => onAppendToken(`back${formatSeconds(defaultKeyDuration)}`)}
            >
              <Delete size={12} /> 加退格
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyRecording}
              onClick={() => onAppendToken(`OK${formatSeconds(defaultKeyDuration)}`)}
            >
              <Check size={12} /> 加 OK
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={busyRecording || !hasMiddleText}
              onClick={() => onSequenceChange(removeLastToken(sequenceText))}
            >
              <Trash2 size={12} /> 删除末项
            </button>

            <span className="toolbar-divider" aria-hidden="true" />

            <button type="button" className="btn btn-sm btn-cyan" onClick={() => onSequenceChange(EXAMPLE_SEQUENCE)}>
              <Sparkles size={12} /> 示例
            </button>
            <button type="button" className="btn btn-sm" disabled={!hasMiddleText} onClick={() => onSequenceChange('')}>
              <Eraser size={12} /> 清空
            </button>
          </div>

          <label className="inline-number-field">
            <span>按键时长</span>
            <input
              type="number"
              min={0.1}
              max={5}
              step={0.05}
              value={defaultKeyDuration}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                if (Number.isFinite(v) && v >= 0.05 && v <= 10) {
                  onDefaultKeyDurationChange(v);
                }
              }}
              className="field-input"
              style={{ width: 58, padding: '4px 6px', textAlign: 'center' }}
            />
            <span>s</span>
          </label>
        </div>

        {hasErrors && (
          <div className="error-box">
            {parseResult.errors.slice(0, 3).map((err, i) => (
              <div key={`${err.index}-${i}`}>• {err.message}</div>
            ))}
          </div>
        )}
          </>
        )}
      </div>

      <details className="collapsible-box">
        <summary>
          <ChevronRight size={14} className="chevron-icon" />
          <span>语法说明</span>
        </summary>
        <div className="syntax-cheat-body">
          <div><code>B0.5</code> 按键亮 0.5 秒 · <code>pause1.3</code> 停顿 1.3 秒 · <code>OK0.5</code> / <code>back0.5</code></div>
          <div><code>(B0.3;pause0.2)*2</code> 重复 2 次 · 分号或换行分隔</div>
        </div>
      </details>
    </div>
  );
};
