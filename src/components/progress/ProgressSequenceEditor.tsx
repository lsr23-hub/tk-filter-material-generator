import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  ImagePlus,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  X
} from 'lucide-react';
import {
  DEFAULT_PROGRESS_SEQUENCE,
  getTickPercent,
  inferQuickModeValues,
  OVERSHOOT_PROGRESS_SEQUENCE,
  progressEventsToDsl,
  removeLastProgressToken,
  removeProgressEventAtIndex,
  reorderProgressEvents,
  smartAddProgressPause,
  SPEED_PRESET_DURATIONS,
  formatProgressChipLabel
} from '../../core/progress/progressDsl.ts';
import {
  compressUploadedTickImage,
  PURE_IMAGE_MAX_SIZE,
  PURE_IMAGE_MIN_SIZE
} from '../../core/progress/progressRenderer.ts';
import type {
  ProgressDslParseResult,
  ProgressEasingId,
  ProgressSpeedPreset,
  ProgressTickItem,
  ProgressTickLabelMode,
  ProgressTimelineEvent
} from '../../core/progress/progressTypes.ts';
import { formatSeconds, formatTimecode } from '../../core/sequenceDsl.ts';

interface ProgressSequenceEditorProps {
  ticks: ProgressTickItem[];
  showTicks: boolean;
  tickLabelMode: ProgressTickLabelMode;
  tickPureImageSize: number;
  easing: ProgressEasingId;
  sequenceText: string;
  middleEvents: ProgressTimelineEvent[];
  parseResult: ProgressDslParseResult;
  leadPauseSec: number;
  tailPauseSec: number;
  onTicksChange: (next: ProgressTickItem[]) => void;
  onShowTicksChange: (show: boolean) => void;
  onTickLabelModeChange: (mode: ProgressTickLabelMode) => void;
  onTickPureImageSizeChange: (size: number) => void;
  onEasingChange: (easing: ProgressEasingId) => void;
  onQuickApply: (targetPercent: number, durationSec: number) => void;
  onSequenceChange: (next: string) => void;
  onLeadPauseChange: (sec: number) => void;
  onTailPauseChange: (sec: number) => void;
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

const SPEED_OPTIONS: Array<{ id: ProgressSpeedPreset; label: string }> = [
  { id: 'slow', label: '慢 (3.2s)' },
  { id: 'medium', label: '中等 (2.0s)' },
  { id: 'fast', label: '快 (1.0s)' }
];

const EASING_OPTIONS: Array<{ id: ProgressEasingId; label: string }> = [
  { id: 'ease-out', label: '先快后慢（推荐）' },
  { id: 'ease-in-out', label: '两头缓入缓出' },
  { id: 'linear', label: '匀速增长' },
  { id: 'back-out', label: '终点轻微回弹' }
];

const TICK_MODE_OPTIONS: Array<{ id: ProgressTickLabelMode; label: string }> = [
  { id: 'text', label: '纯文字' },
  { id: 'text-image', label: '文字+图片' },
  { id: 'image', label: '纯图片' }
];

export const ProgressSequenceEditor: React.FC<ProgressSequenceEditorProps> = ({
  ticks,
  showTicks,
  tickLabelMode,
  tickPureImageSize,
  easing,
  sequenceText,
  middleEvents,
  parseResult,
  leadPauseSec,
  tailPauseSec,
  onTicksChange,
  onShowTicksChange,
  onTickLabelModeChange,
  onTickPureImageSizeChange,
  onEasingChange,
  onQuickApply,
  onSequenceChange,
  onLeadPauseChange,
  onTailPauseChange,
  onAppendToken
}) => {
  const [isTicksCollapsed, setIsTicksCollapsed] = useState(false);
  const [isSequenceCollapsed, setIsSequenceCollapsed] = useState(false);
  const [isEditingText, setIsEditingText] = useState(false);
  const [uploadTargetIdx, setUploadTargetIdx] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [isDraggingOut, setIsDraggingOut] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    index: number;
    position: 'before' | 'after';
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sequenceCardRef = useRef<HTMLDivElement | null>(null);
  const tickImageInputRef = useRef<HTMLInputElement | null>(null);
  const isDraggingOutRef = useRef(false);
  const didHandleDropRef = useRef(false);
  const cancelledByEscRef = useRef(false);
  const noticeTimerRef = useRef<number | null>(null);

  const hasErrors = parseResult.errors.length > 0;
  const hasMiddleText = sequenceText.trim().length > 0;
  const showTextMode = isEditingText || hasErrors;
  const quickValues = inferQuickModeValues(middleEvents);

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
      const label = formatProgressChipLabel(target);
      const remaining = removeProgressEventAtIndex(middleEvents, idx);
      onSequenceChange(progressEventsToDsl(remaining));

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

  const handleTickImagePick = async (file: File | undefined) => {
    if (!file || uploadTargetIdx === null) return;
    setUploadError(null);
    try {
      const dataUrl = await compressUploadedTickImage(file, 320);
      const next = ticks.map((t, i) =>
        i === uploadTargetIdx ? { ...t, imageDataUrl: dataUrl } : t
      );
      onTicksChange(next);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '图片处理失败');
    } finally {
      setUploadTargetIdx(null);
    }
  };

  const handleAddTick = () => {
    if (ticks.length >= 8) return;
    const next: ProgressTickItem[] = [
      { id: `tick-${Date.now()}`, label: `LEVEL ${ticks.length + 1}`, imageDataUrl: null },
      ...ticks
    ];
    onTicksChange(next);
  };

  const handleRemoveTick = (idx: number) => {
    if (ticks.length <= 2) return;
    onTicksChange(ticks.filter((_t, i) => i !== idx));
  };

  const draggingBlock = dragIndex !== null ? middleEvents[dragIndex] : null;

  return (
    <div className="tab-pane">
      <input
        ref={tickImageInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleTickImagePick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Card 1: Quick Mode */}
      <div className="card-block">
        <div className="card-block-header">
          <span>快速模式</span>
          <span className="status-chip ok">
            终点 {Math.round(quickValues.targetPercent)}% · {formatSeconds(quickValues.duration)}s
          </span>
        </div>

        <div className="slider-row">
          <div className="slider-label-row">
            <span>终点位置</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                aria-label="终点百分比"
                className="field-input"
                style={{ width: 62, padding: '3px 6px', textAlign: 'center' }}
                value={Math.round(quickValues.targetPercent)}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  if (Number.isFinite(v)) {
                    onQuickApply(Math.max(0, Math.min(100, v)), quickValues.duration);
                  }
                }}
              />
              <span style={{ color: 'var(--cyan)', fontWeight: 700 }}>%</span>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={quickValues.targetPercent}
            onChange={(e) => onQuickApply(Number(e.target.value), quickValues.duration)}
          />
        </div>

        {/* Quick-snap to any tick position */}
        {ticks.length > 0 && (
          <div className="chip-row">
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginRight: 2 }}>
              对齐刻度：
            </span>
            {ticks.map((t, idx) => {
              const pct = getTickPercent(idx, ticks.length);
              const isSelected = Math.abs(quickValues.targetPercent - pct) <= 1;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`btn btn-sm ${isSelected ? 'btn-cyan' : ''}`}
                  onClick={() => onQuickApply(pct, quickValues.duration)}
                  title={`将终点设为 ${pct}%`}
                >
                  {tickLabelMode !== 'text' && t.imageDataUrl && (
                    <img
                      src={t.imageDataUrl}
                      alt=""
                      style={{ width: 14, height: 14, borderRadius: 3, objectFit: 'cover' }}
                    />
                  )}
                  <span>
                    {tickLabelMode === 'image'
                      ? `${pct}%`
                      : t.label.trim() || `${pct}%`}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid-2" style={{ alignItems: 'end' }}>
          <div className="slider-row">
            <div className="slider-label-row">
              <span>增长速度</span>
            </div>
            <div className="segmented" role="group" aria-label="增长速度预设">
              {SPEED_OPTIONS.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  className={quickValues.speedPreset === sp.id ? 'active' : ''}
                  onClick={() => onQuickApply(quickValues.targetPercent, SPEED_PRESET_DURATIONS[sp.id])}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="slider-row">
            <div className="slider-label-row">
              <span>增速曲线</span>
            </div>
            <select
              className="field-select"
              value={easing}
              onChange={(e) => onEasingChange(e.target.value as ProgressEasingId)}
            >
              {EASING_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Card 2: Left-side Tick Labels (Text + Image) */}
      <div className="card-block">
        <div className="card-block-header">
          <button
            type="button"
            className="card-collapse-trigger"
            aria-expanded={!isTicksCollapsed}
            title={isTicksCollapsed ? '展开刻度标签' : '收起刻度标签'}
            onClick={() => setIsTicksCollapsed((prev) => !prev)}
          >
            <span>左侧刻度标签（文字 / 图片）</span>
            <ChevronRight size={14} className={`chevron-icon ${!isTicksCollapsed ? 'expanded' : ''}`} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <label className={`pill-toggle ${showTicks ? 'active' : ''}`} style={{ padding: '3px 9px' }}>
              <input
                type="checkbox"
                checked={showTicks}
                onChange={(e) => onShowTicksChange(e.target.checked)}
              />
              <span>显示</span>
            </label>
            <button
              type="button"
              className="btn btn-sm"
              disabled={ticks.length >= 8}
              onClick={() => {
                if (isTicksCollapsed) setIsTicksCollapsed(false);
                handleAddTick();
              }}
              title="新增一档刻度（最多 8 档）"
            >
              <Plus size={12} /> 添加
            </button>
          </div>
        </div>

        {!isTicksCollapsed && (
          <>
            <div className="tick-mode-bar">
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
                标签模式
              </span>
              <div className="segmented" role="group" aria-label="刻度标签模式">
                {TICK_MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={tickLabelMode === m.id ? 'active' : ''}
                    onClick={() => onTickLabelModeChange(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {tickLabelMode === 'image' && (
              <div className="slider-row">
                <div className="slider-label-row">
                  <span>纯图片大小（限制 {PURE_IMAGE_MIN_SIZE}–{PURE_IMAGE_MAX_SIZE}px）</span>
                  <span className="slider-value">{tickPureImageSize}px</span>
                </div>
                <input
                  type="range"
                  min={PURE_IMAGE_MIN_SIZE}
                  max={PURE_IMAGE_MAX_SIZE}
                  step={4}
                  value={tickPureImageSize}
                  onChange={(e) => onTickPureImageSizeChange(Number(e.target.value))}
                />
              </div>
            )}

            <div className="tick-editor-list">
              {ticks.map((tick, idx) => {
                const pct = getTickPercent(idx, ticks.length);
                return (
                  <div key={tick.id} className="tick-editor-row">
                    <button
                      type="button"
                      className="tick-pct-pill"
                      onClick={() => onQuickApply(pct, quickValues.duration)}
                      title={`点击将终点对齐到 ${pct}%`}
                    >
                      {pct}%
                    </button>

                    {tickLabelMode !== 'image' ? (
                      <input
                        type="text"
                        className="field-input"
                        value={tick.label}
                        placeholder={tickLabelMode === 'text' ? '输入刻度文字' : '输入文字（留空则仅显示图片）'}
                        onChange={(e) => {
                          const next = ticks.map((t, i) =>
                            i === idx ? { ...t, label: e.target.value } : t
                          );
                          onTicksChange(next);
                        }}
                      />
                    ) : (
                      <div className="tick-pure-image-slot">
                        {tick.imageDataUrl ? (
                          <div className="tick-thumb-wrap large" title="已上传图片标签">
                            <img src={tick.imageDataUrl} alt={`刻度 ${pct}%`} className="tick-thumb-img" />
                            <button
                              type="button"
                              className="tick-thumb-clear"
                              title="移除图片"
                              aria-label="移除图片"
                              onClick={() => {
                                const next = ticks.map((t, i) =>
                                  i === idx ? { ...t, imageDataUrl: null } : t
                                );
                                onTicksChange(next);
                              }}
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ) : (
                          <span className="tick-pure-empty">未上传图片</span>
                        )}
                      </div>
                    )}

                    {tickLabelMode === 'text-image' && tick.imageDataUrl ? (
                      <div className="tick-thumb-wrap" title="已上传图片标签">
                        <img src={tick.imageDataUrl} alt={tick.label || `刻度 ${pct}%`} className="tick-thumb-img" />
                        <button
                          type="button"
                          className="tick-thumb-clear"
                          title="移除图片"
                          aria-label="移除图片"
                          onClick={() => {
                            const next = ticks.map((t, i) =>
                              i === idx ? { ...t, imageDataUrl: null } : t
                            );
                            onTicksChange(next);
                          }}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ) : null}

                    {tickLabelMode !== 'text' && (
                      <button
                        type="button"
                        className={`btn btn-sm ${tick.imageDataUrl ? 'btn-cyan' : ''}`}
                        onClick={() => {
                          setUploadTargetIdx(idx);
                          tickImageInputRef.current?.click();
                        }}
                        title={tick.imageDataUrl ? '更换图片标签' : '上传图片作为标签'}
                      >
                        <ImagePlus size={13} />
                        {tickLabelMode === 'image' ? (tick.imageDataUrl ? '更换' : '上传图片') : null}
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={ticks.length <= 2}
                      onClick={() => handleRemoveTick(idx)}
                      title="删除此档"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
            {uploadError && <div className="error-box">{uploadError}</div>}
          </>
        )}
      </div>

      {/* Card 3: Sequence / Text DSL Editor */}
      <div
        ref={sequenceCardRef}
        className={`card-block ${isDraggingOut ? 'card-deleting' : ''}`}
      >
        <div className="card-block-header">
          <button
            type="button"
            className="card-collapse-trigger"
            aria-expanded={!isSequenceCollapsed}
            title={isSequenceCollapsed ? '展开动画序列' : '收起动画序列'}
            onClick={() => setIsSequenceCollapsed((prev) => !prev)}
          >
            <span>动画序列（文本调数字）</span>
            <ChevronRight size={14} className={`chevron-icon ${!isSequenceCollapsed ? 'expanded' : ''}`} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {hasErrors ? (
              <span className="status-chip error">
                <AlertTriangle size={12} /> {parseResult.errors.length} 处有误
              </span>
            ) : (
              <span className="status-chip ok">
                <CheckCircle2 size={12} /> {parseResult.moveEvents.length} 段 · {formatTimecode(parseResult.totalDuration)}
              </span>
            )}
            <button
              type="button"
              className={`btn btn-sm icon-only-btn ${showTextMode ? 'btn-cyan' : ''}`}
              title={showTextMode ? '返回模块模式' : '文本模式（直接改数字）'}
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
                  placeholder="to76:2.0"
                  spellCheck={false}
                />
              </>
            ) : (
              <div
                className="dsl-blocks-area"
                onDragOver={(e) => {
                  if (dragIndex !== null) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (e.target !== e.currentTarget || dragIndex === null) return;
                  e.preventDefault();
                  didHandleDropRef.current = true;
                  if (middleEvents.length > 0) {
                    const reordered = reorderProgressEvents(
                      middleEvents,
                      dragIndex,
                      middleEvents.length - 1,
                      'after'
                    );
                    if (reordered !== middleEvents) {
                      onSequenceChange(progressEventsToDsl(reordered));
                    }
                  }
                  clearDragState();
                }}
              >
                <BookendPauseBlock label="片头" value={leadPauseSec} onChange={onLeadPauseChange} />

                {middleEvents.map((ev, idx) => {
                  const isDragging = dragIndex === idx;
                  const isDropBefore =
                    dropIndicator?.index === idx && dropIndicator.position === 'before';
                  const isDropAfter =
                    dropIndicator?.index === idx && dropIndicator.position === 'after';
                  const kindClass = ev.type === 'pause' ? 'kind-pause' : 'kind-move';
                  return (
                    <div
                      key={ev.id}
                      draggable
                      className={`seq-block ${kindClass} ${isDragging ? 'dragging' : ''} ${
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
                        const reordered = reorderProgressEvents(middleEvents, dragIndex, idx, position);
                        if (reordered !== middleEvents) {
                          onSequenceChange(progressEventsToDsl(reordered));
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
                      {formatProgressChipLabel(ev)}
                    </div>
                  );
                })}

                <BookendPauseBlock label="片尾" value={tailPauseSec} onChange={onTailPauseChange} />
              </div>
            )}

            {isDraggingOut && draggingBlock && (
              <div className="drag-delete-banner" role="status" aria-live="polite">
                <Trash2 size={13} />
                <span>松手删除「{formatProgressChipLabel(draggingBlock)}」</span>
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
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onAppendToken('to90:0.8')}
                >
                  <Plus size={12} /> 加阶段
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onSequenceChange(smartAddProgressPause(sequenceText, 0.5))}
                >
                  <Clock size={12} /> 加 0.5s 停留
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={!hasMiddleText}
                  onClick={() => onSequenceChange(removeLastProgressToken(sequenceText))}
                >
                  <Trash2 size={12} /> 删除末项
                </button>

                <span className="toolbar-divider" aria-hidden="true" />

                <button
                  type="button"
                  className="btn btn-sm btn-cyan"
                  onClick={() => onSequenceChange(OVERSHOOT_PROGRESS_SEQUENCE)}
                >
                  <Sparkles size={12} /> 冲高回落示例
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onSequenceChange(DEFAULT_PROGRESS_SEQUENCE)}
                >
                  <RotateCcw size={12} /> 默认
                </button>
              </div>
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
          <span>文本调数字语法</span>
        </summary>
        <div className="syntax-cheat-body">
          <div>
            <code>to76:2.0</code> 表示 2.0 秒涨到 76%（直接改数字即可控速与改终点）
          </div>
          <div>
            <code>to88:1.4;pause0.2;to74:0.65</code> 多段变速（1.4秒冲到88% → 停0.2秒 → 0.65秒回落到74%）
          </div>
        </div>
      </details>
    </div>
  );
};
