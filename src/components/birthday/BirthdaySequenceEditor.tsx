import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock,
  Eraser,
  Lock,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Type,
  Wand2
} from 'lucide-react';
import {
  birthdayEventsToDsl,
  clampDateValue,
  daysInMonth,
  DEFAULT_BIRTHDAY_SEQUENCE,
  formatBirthdayChipLabel,
  MONTH_NAMES_EN,
  removeBirthdayEventAtIndex,
  removeLastBirthdayToken,
  reorderBirthdayEvents,
  smartAddBirthdayPause
} from '../../core/birthday/birthdayDsl.ts';
import type {
  BirthdayActionId,
  BirthdayDateFormat,
  BirthdayDisplayMode,
  BirthdayDslParseResult,
  BirthdayTimelineEvent,
  DateValue
} from '../../core/birthday/birthdayTypes.ts';
import { formatSeconds, formatTimecode } from '../../core/sequenceDsl.ts';

interface BirthdaySequenceEditorProps {
  displayMode: BirthdayDisplayMode;
  dateFormat: BirthdayDateFormat;
  minYear: number;
  maxYear: number;
  initialDate: DateValue;
  targetDate: DateValue;
  autoInitialDate: boolean;
  sequenceText: string;
  middleEvents: BirthdayTimelineEvent[];
  parseResult: BirthdayDslParseResult;
  leadPauseSec: number;
  tailPauseSec: number;
  defaultStepDuration: number;
  isRecording: boolean;
  recordCountdown: number | null;
  recordingElapsedSec: number;
  onDisplayModeChange: (mode: BirthdayDisplayMode) => void;
  onInitialDateChange: (next: DateValue) => void;
  onTargetDateChange: (next: DateValue) => void;
  onAutoInitialDateChange: (enabled: boolean) => void;
  onRerollAutoInitialDate: () => void;
  onGenerateSequence: (includeOk: boolean) => void;
  onSequenceChange: (next: string) => void;
  onLeadPauseChange: (sec: number) => void;
  onTailPauseChange: (sec: number) => void;
  onDefaultStepDurationChange: (dur: number) => void;
  onToggleRecording: () => void;
  onAppendToken: (token: string) => void;
}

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
    <div className="seq-block kind-bookend" title={`${label}固定停顿（不可删除，可修改时长）`}>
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

interface DateFieldSelectorProps {
  label: string;
  value: DateValue;
  displayMode: BirthdayDisplayMode;
  dateFormat: BirthdayDateFormat;
  minYear: number;
  maxYear: number;
  disabled?: boolean;
  headerAction?: React.ReactNode;
  onChange: (next: DateValue) => void;
}

const DateFieldSelector: React.FC<DateFieldSelectorProps> = ({
  label,
  value,
  displayMode,
  dateFormat,
  minYear,
  maxYear,
  disabled = false,
  headerAction,
  onChange
}) => {
  const showYear = displayMode === 'ymd' || displayMode === 'ym';
  const showMonth = true;
  const showDay = displayMode === 'ymd' || displayMode === 'md';
  const maxDays = daysInMonth(value.year, value.month);

  const years: number[] = [];
  for (let y = maxYear; y >= minYear; y--) {
    years.push(y);
  }

  return (
    <div className="date-field-group">
      <div className="date-field-header">
        <span className="date-field-label">{label}</span>
        {headerAction}
      </div>
      <div className="date-selects-row">
        {showYear && (
          <select
            className="field-select date-select"
            aria-label={`${label}年份`}
            disabled={disabled}
            value={value.year}
            onChange={(e) =>
              onChange(clampDateValue({ ...value, year: Number(e.target.value) }, minYear, maxYear))
            }
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}年
              </option>
            ))}
          </select>
        )}

        {showMonth && (
          <select
            className="field-select date-select"
            aria-label={`${label}月份`}
            disabled={disabled}
            value={value.month}
            onChange={(e) =>
              onChange(clampDateValue({ ...value, month: Number(e.target.value) }, minYear, maxYear))
            }
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {dateFormat === 'en' ? `${m}月 (${MONTH_NAMES_EN[m - 1]})` : `${m}月`}
              </option>
            ))}
          </select>
        )}

        {showDay && (
          <select
            className="field-select date-select"
            aria-label={`${label}日期`}
            disabled={disabled}
            value={Math.min(value.day, maxDays)}
            onChange={(e) =>
              onChange(clampDateValue({ ...value, day: Number(e.target.value) }, minYear, maxYear))
            }
          >
            {Array.from({ length: maxDays }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}日
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};

function getBirthdayBlockKindClass(ev: BirthdayTimelineEvent): string {
  if (ev.type === 'pause') return 'kind-pause';
  if (ev.action === 'OK') return 'kind-ok';
  if (ev.action?.endsWith('-')) return 'kind-minus';
  return 'kind-plus';
}

const MODE_OPTIONS: Array<{ id: BirthdayDisplayMode; label: string }> = [
  { id: 'ymd', label: '年月日模式' },
  { id: 'md', label: '月日模式' },
  { id: 'ym', label: '年月模式' }
];

export const BirthdaySequenceEditor: React.FC<BirthdaySequenceEditorProps> = ({
  displayMode,
  dateFormat,
  minYear,
  maxYear,
  initialDate,
  targetDate,
  autoInitialDate,
  sequenceText,
  middleEvents,
  parseResult,
  leadPauseSec,
  tailPauseSec,
  defaultStepDuration,
  isRecording,
  recordCountdown,
  recordingElapsedSec,
  onDisplayModeChange,
  onInitialDateChange,
  onTargetDateChange,
  onAutoInitialDateChange,
  onRerollAutoInitialDate,
  onGenerateSequence,
  onSequenceChange,
  onLeadPauseChange,
  onTailPauseChange,
  onDefaultStepDurationChange,
  onToggleRecording,
  onAppendToken
}) => {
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
      const label = formatBirthdayChipLabel(target);
      const remaining = removeBirthdayEventAtIndex(middleEvents, idx);
      onSequenceChange(birthdayEventsToDsl(remaining));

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

  const showMonthBtns = true;
  const showDayBtns = displayMode === 'ymd' || displayMode === 'md';
  const showYearBtns = displayMode === 'ymd' || displayMode === 'ym';

  const appendAction = (action: BirthdayActionId) => {
    const dur = action === 'OK' ? Math.max(0.6, defaultStepDuration) : defaultStepDuration;
    onAppendToken(`${action}${formatSeconds(dur)}`);
  };

  return (
    <div className="tab-pane">
      {/* Mode + Start->Target Quick Generator */}
      <div className="card-block">
        <div className="card-block-header">
          <span>展示模式与快速生成</span>
          <div className="segmented" role="group" aria-label="生日展示模式">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                className={displayMode === m.id ? 'active' : ''}
                onClick={() => onDisplayModeChange(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="quick-gen-grid">
          <DateFieldSelector
            label="起始日期"
            value={initialDate}
            displayMode={displayMode}
            dateFormat={dateFormat}
            minYear={minYear}
            maxYear={maxYear}
            disabled={autoInitialDate}
            headerAction={
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <label
                  className={`auto-date-toggle ${autoInitialDate ? 'active' : ''}`}
                  title="根据目标生日自动推算每项相差 2~4 步的起始日期，控制视频总时长"
                >
                  <input
                    type="checkbox"
                    checked={autoInitialDate}
                    onChange={(e) => onAutoInitialDateChange(e.target.checked)}
                  />
                  <span>自动</span>
                </label>
                {autoInitialDate && (
                  <button
                    type="button"
                    className="reroll-date-btn"
                    onClick={onRerollAutoInitialDate}
                    title="换一组随机起始日期（每项相差 2~4 步）"
                    aria-label="重新随机起始日期"
                  >
                    <RefreshCw size={11} />
                  </button>
                )}
              </div>
            }
            onChange={onInitialDateChange}
          />
          <DateFieldSelector
            label="目标生日"
            value={targetDate}
            displayMode={displayMode}
            dateFormat={dateFormat}
            minYear={minYear}
            maxYear={maxYear}
            onChange={onTargetDateChange}
          />
        </div>

        <div className="editor-actions-row">
          <label className={`pill-toggle ${includeOkOnGen ? 'active' : ''}`}>
            <input
              type="checkbox"
              checked={includeOkOnGen}
              onChange={(e) => setIncludeOkOnGen(e.target.checked)}
            />
            <span>末尾加 OK 收起</span>
          </label>

          <button
            type="button"
            className="btn btn-primary"
            disabled={busyRecording}
            onClick={() => onGenerateSequence(includeOkOnGen)}
          >
            <Wand2 size={13} /> 一键生成序列
          </button>
        </div>
      </div>

      {/* Follow-along recording */}
      <div className={`mode-banner ${busyRecording ? 'recording' : ''}`}>
        <div style={{ fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}>
          <CircleDot size={15} color={busyRecording ? '#fe2c55' : '#25f4ee'} />
          <span>
            {isCountingDown
              ? `准备录制 ${recordCountdown}...`
              : isRecording
                ? `录制中 ${recordingElapsedSec.toFixed(2)}s（点击画布 + / - / OK）`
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

      {/* Sequence editor */}
      <div
        ref={sequenceCardRef}
        className={`card-block ${isDraggingOut ? 'card-deleting' : ''}`}
      >
        <div className="card-block-header">
          <button
            type="button"
            className="card-collapse-trigger"
            aria-expanded={!isSequenceCollapsed}
            title={isSequenceCollapsed ? '展开动作序列' : '收起动作序列'}
            onClick={() => setIsSequenceCollapsed((prev) => !prev)}
          >
            <span>动作序列</span>
            <ChevronRight size={14} className={`chevron-icon ${!isSequenceCollapsed ? 'expanded' : ''}`} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {hasErrors ? (
              <span className="status-chip error">
                <AlertTriangle size={12} /> {parseResult.errors.length} 处有误
              </span>
            ) : (
              <span className="status-chip ok">
                <CheckCircle2 size={12} /> {parseResult.actionEvents.length} 步 · {formatTimecode(parseResult.totalDuration)}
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
              placeholder="M+0.35;D+0.35;Y-0.35;pause0.35;OK0.8"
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
                const reordered = reorderBirthdayEvents(middleEvents, dragIndex, middleEvents.length - 1, 'after');
                if (reordered !== middleEvents) {
                  onSequenceChange(birthdayEventsToDsl(reordered));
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
                  className={`seq-block ${getBirthdayBlockKindClass(ev)} ${isDragging ? 'dragging' : ''} ${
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
                    const reordered = reorderBirthdayEvents(middleEvents, dragIndex, idx, position);
                    if (reordered !== middleEvents) {
                      onSequenceChange(birthdayEventsToDsl(reordered));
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
                  {formatBirthdayChipLabel(ev)}
                </div>
              );
            })}

            <BookendPauseBlock label="片尾" value={tailPauseSec} onChange={onTailPauseChange} />
          </div>
        )}

        {isDraggingOut && draggingBlock && (
          <div className="drag-delete-banner" role="status" aria-live="polite">
            <Trash2 size={13} />
            <span>松手删除「{formatBirthdayChipLabel(draggingBlock)}」</span>
          </div>
        )}

        {!isDraggingOut && deletedNotice && (
          <div className="delete-toast-banner" role="status" aria-live="polite">
            <Trash2 size={13} />
            <span>{deletedNotice}</span>
          </div>
        )}

        <div className="editor-actions-row">
          <div className="chip-row">
            {showMonthBtns && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyRecording}
                  onClick={() => appendAction('M+')}
                >
                  月 +
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyRecording}
                  onClick={() => appendAction('M-')}
                >
                  月 -
                </button>
              </>
            )}

            {showDayBtns && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyRecording}
                  onClick={() => appendAction('D+')}
                >
                  日 +
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyRecording}
                  onClick={() => appendAction('D-')}
                >
                  日 -
                </button>
              </>
            )}

            {showYearBtns && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyRecording}
                  onClick={() => appendAction('Y+')}
                >
                  年 +
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyRecording}
                  onClick={() => appendAction('Y-')}
                >
                  年 -
                </button>
              </>
            )}

            <button
              type="button"
              className="btn btn-sm"
              disabled={busyRecording}
              onClick={() => onSequenceChange(smartAddBirthdayPause(sequenceText, 0.5))}
              title="插入 0.5s 停留，连续点击自动累加"
            >
              <Clock size={12} /> 加 0.5s 停留
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyRecording}
              onClick={() => appendAction('OK')}
            >
              <Check size={12} /> 加 OK
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={busyRecording || !hasMiddleText}
              onClick={() => onSequenceChange(removeLastBirthdayToken(sequenceText))}
            >
              <Trash2 size={12} /> 删除末项
            </button>

            <span className="toolbar-divider" aria-hidden="true" />

            <button
              type="button"
              className="btn btn-sm btn-cyan"
              onClick={() => onSequenceChange(DEFAULT_BIRTHDAY_SEQUENCE)}
            >
              <Sparkles size={12} /> 示例
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!hasMiddleText}
              onClick={() => onSequenceChange('')}
            >
              <Eraser size={12} /> 清空
            </button>
          </div>

          <label className="inline-number-field">
            <span>单步时长</span>
            <input
              type="number"
              min={0.1}
              max={5}
              step={0.05}
              value={defaultStepDuration}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                if (Number.isFinite(v) && v >= 0.05 && v <= 10) {
                  onDefaultStepDurationChange(v);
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
          <div>
            <code>M+0.35</code> / <code>M-0.35</code> 月份加减 · <code>D+0.35</code> / <code>D-0.35</code> 日期加减 · <code>Y+0.35</code> / <code>Y-0.35</code> 年份加减
          </div>
          <div>
            <code>pause0.5</code> 停顿 0.5 秒 · <code>OK0.8</code> 点击确认收起成圆角矩形 · <code>(D+0.25)*3</code> 重复 3 次
          </div>
        </div>
      </details>
    </div>
  );
};
