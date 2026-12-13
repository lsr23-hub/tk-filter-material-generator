import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, ImagePlus, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import {
  computeBirthdayGeometry,
  computeBirthdayStateAtTime,
  hitTestBirthday,
  renderBirthdayFrame
} from '../../core/birthday/birthdayRenderer.ts';
import type {
  BirthdayActionId,
  BirthdayEvaluatedState,
  BirthdayField,
  BirthdayManualTrigger,
  BirthdayStyleConfig,
  BirthdayTimelineEvent,
  DateValue
} from '../../core/birthday/birthdayTypes.ts';
import { FRAME_HEIGHT, FRAME_WIDTH } from '../../core/renderer.ts';
import type { PreviewBackdrop } from '../../core/types.ts';

interface UnderlayMedia {
  url: string;
  kind: 'video' | 'image';
  name: string;
}

interface BirthdayPreviewStageProps {
  styleConfig: BirthdayStyleConfig;
  initialDate: DateValue;
  events: BirthdayTimelineEvent[];
  totalDuration: number;
  currentTime: number;
  isPlaying: boolean;
  backdrop: PreviewBackdrop;
  isRecording: boolean;
  recordCountdown: number | null;
  manualTrigger: BirthdayManualTrigger | null;
  overrideDate: DateValue | null;
  overrideCollapsed: boolean | null;
  onBackdropChange: (b: PreviewBackdrop) => void;
  onActionTrigger: (action: BirthdayActionId) => void;
  onExpandPreview: () => void;
  onPickerYRatioChange: (yRatio: number) => void;
  onOkYRatioChange: (yRatio: number) => void;
  timelineSlot?: React.ReactNode;
}

function actionToFieldAndDir(action: BirthdayActionId): { field: BirthdayField; direction: 1 | -1 } | null {
  switch (action) {
    case 'M+':
      return { field: 'month', direction: 1 };
    case 'M-':
      return { field: 'month', direction: -1 };
    case 'D+':
      return { field: 'day', direction: 1 };
    case 'D-':
      return { field: 'day', direction: -1 };
    case 'Y+':
      return { field: 'year', direction: 1 };
    case 'Y-':
      return { field: 'year', direction: -1 };
    default:
      return null;
  }
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function buildIdleOverrideState(
  overrideDate: DateValue | null,
  overrideCollapsed: boolean | null
): BirthdayEvaluatedState | null {
  if (overrideDate === null && overrideCollapsed === null) return null;
  const collapsed = Boolean(overrideCollapsed);
  return {
    date: overrideDate ?? { year: 2020, month: 1, day: 9 },
    activeStep: null,
    collapseProgress: collapsed ? 1 : 0,
    okPressProgress: 0,
    isCollapsed: collapsed
  };
}

function buildManualAnimState(
  trigger: BirthdayManualTrigger,
  elapsedSec: number,
  style: BirthdayStyleConfig,
  fallbackCollapsed: boolean
): BirthdayEvaluatedState {
  if (trigger.action === 'OK') {
    const collapsing = trigger.targetCollapsed ?? true;
    const collapseDur = Math.max(0.18, style.collapseDuration);
    if (collapsing) {
      const okPressProgress = Math.min(1, elapsedSec / 0.14);
      const rawCollapse = Math.max(0, Math.min(1, (elapsedSec - 0.05) / collapseDur));
      const collapseProgress = easeInOutCubic(rawCollapse);
      return {
        date: trigger.nextDate,
        activeStep: null,
        collapseProgress,
        okPressProgress,
        isCollapsed: collapseProgress >= 0.99
      };
    }
    // Expanding back from collapsed state
    const rawExpand = Math.max(0, Math.min(1, elapsedSec / collapseDur));
    const collapseProgress = 1 - easeInOutCubic(rawExpand);
    return {
      date: trigger.nextDate,
      activeStep: null,
      collapseProgress,
      okPressProgress: 0,
      isCollapsed: collapseProgress >= 0.99
    };
  }

  const progress = Math.max(0, Math.min(1, elapsedSec / Math.max(0.05, trigger.duration)));
  const parsed = actionToFieldAndDir(trigger.action);
  return {
    date: trigger.nextDate,
    activeStep: parsed
      ? {
          field: parsed.field,
          action: trigger.action,
          direction: parsed.direction,
          prevDate: trigger.prevDate,
          nextDate: trigger.nextDate,
          progress
        }
      : null,
    collapseProgress: fallbackCollapsed ? 1 : 0,
    okPressProgress: 0,
    isCollapsed: fallbackCollapsed
  };
}

export const BirthdayPreviewStage: React.FC<BirthdayPreviewStageProps> = ({
  styleConfig,
  initialDate,
  events,
  totalDuration,
  currentTime,
  isPlaying,
  backdrop,
  isRecording,
  recordCountdown,
  manualTrigger,
  overrideDate,
  overrideCollapsed,
  onBackdropChange,
  onActionTrigger,
  onExpandPreview,
  onPickerYRatioChange,
  onOkYRatioChange,
  timelineSlot
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draggingTarget, setDraggingTarget] = useState<'picker' | 'ok' | null>(null);

  const [underlay, setUnderlay] = useState<UnderlayMedia | null>(null);
  const [underlayOpacity, setUnderlayOpacity] = useState(1.0);
  const [underlayRate, setUnderlayRate] = useState<0.5 | 1.0>(1.0);
  const [underlayPlaying, setUnderlayPlaying] = useState(false);

  const latestRenderStateRef = useRef({
    styleConfig,
    initialDate,
    events,
    totalDuration,
    currentTime,
    overrideDate,
    overrideCollapsed
  });
  latestRenderStateRef.current = {
    styleConfig,
    initialDate,
    events,
    totalDuration,
    currentTime,
    overrideDate,
    overrideCollapsed
  };

  // Resting / timeline-driven frame render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const overrideState =
      overrideDate !== null || overrideCollapsed !== null
        ? buildIdleOverrideState(overrideDate ?? initialDate, overrideCollapsed)
        : null;

    renderBirthdayFrame(ctx, styleConfig, initialDate, events, currentTime, {
      backdrop: 'transparent',
      totalDuration,
      overrideState
    });
  }, [styleConfig, initialDate, events, currentTime, totalDuration, overrideDate, overrideCollapsed]);

  // 60fps animation loop for manual clicks / collapse / expand / recording strokes
  useEffect(() => {
    if (!manualTrigger) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const step = () => {
      const elapsed = (performance.now() - manualTrigger.startedAt) / 1000;
      const latest = latestRenderStateRef.current;

      if (elapsed >= manualTrigger.duration) {
        const restingOverride =
          latest.overrideDate !== null || latest.overrideCollapsed !== null
            ? buildIdleOverrideState(latest.overrideDate ?? latest.initialDate, latest.overrideCollapsed)
            : null;
        renderBirthdayFrame(ctx, latest.styleConfig, latest.initialDate, latest.events, latest.currentTime, {
          backdrop: 'transparent',
          totalDuration: latest.totalDuration,
          overrideState: restingOverride
        });
        return;
      }

      const animState = buildManualAnimState(
        manualTrigger,
        elapsed,
        latest.styleConfig,
        Boolean(latest.overrideCollapsed)
      );
      renderBirthdayFrame(ctx, latest.styleConfig, latest.initialDate, latest.events, latest.currentTime, {
        backdrop: 'transparent',
        totalDuration: latest.totalDuration,
        overrideState: animState
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [manualTrigger]);

  useEffect(() => {
    return () => {
      if (underlay?.url) {
        URL.revokeObjectURL(underlay.url);
      }
    };
  }, [underlay]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !underlay || underlay.kind !== 'video') return;
    vid.playbackRate = underlayRate;
    if (isPlaying) {
      if (Math.abs(vid.currentTime - currentTime) > 0.22) {
        vid.currentTime = Math.min(currentTime, vid.duration || currentTime);
      }
      if (vid.paused) {
        void vid.play().catch(() => {});
        setUnderlayPlaying(true);
      }
    } else if (!underlayPlaying && Math.abs(vid.currentTime - currentTime) > 0.08 && !isRecording) {
      vid.currentTime = Math.min(currentTime, vid.duration || currentTime);
    }
  }, [isPlaying, currentTime, underlay, underlayRate, underlayPlaying, isRecording]);

  const handleLoadFile = (file: File | undefined) => {
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) return;

    if (underlay?.url) {
      URL.revokeObjectURL(underlay.url);
    }
    const url = URL.createObjectURL(file);
    setUnderlay({ url, kind: isVideo ? 'video' : 'image', name: file.name });
    setUnderlayPlaying(false);
    onBackdropChange('underlay');
  };

  const handleClearUnderlay = () => {
    if (underlay?.url) {
      URL.revokeObjectURL(underlay.url);
    }
    setUnderlay(null);
    setUnderlayPlaying(false);
    if (backdrop === 'underlay') {
      onBackdropChange('checker');
    }
  };

  const toggleUnderlayPlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = underlayRate;
    if (vid.paused) {
      void vid.play().catch(() => {});
      setUnderlayPlaying(true);
    } else {
      vid.pause();
      setUnderlayPlaying(false);
    }
  };

  const resetUnderlayTime = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = 0;
  };

  const evaluatedNow =
    overrideDate !== null || overrideCollapsed !== null
      ? buildIdleOverrideState(overrideDate ?? initialDate, overrideCollapsed)!
      : computeBirthdayStateAtTime(events, initialDate, currentTime, styleConfig);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const logicalX = ((e.clientX - rect.left) / rect.width) * FRAME_WIDTH;
    const logicalY = ((e.clientY - rect.top) / rect.height) * FRAME_HEIGHT;

    const geom = computeBirthdayGeometry(styleConfig);
    const hit = hitTestBirthday(logicalX, logicalY, geom, styleConfig, evaluatedNow.isCollapsed);
    if (!hit) return;

    if (hit.kind === 'collapsed-bar') {
      onExpandPreview();
      return;
    }
    onActionTrigger(hit.action);
  };

  const startVerticalDrag = (
    target: 'picker' | 'ok',
    startYRatio: number,
    minRatio: number,
    maxRatio: number,
    onChange: (next: number) => void
  ) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const frameEl = frameRef.current;
    if (!frameEl) return;

    setDraggingTarget(target);
    const startClientY = e.clientY;
    const frameHeightPx = frameEl.getBoundingClientRect().height;

    const onMove = (moveEv: PointerEvent) => {
      const dy = moveEv.clientY - startClientY;
      const nextRatio = Math.max(minRatio, Math.min(maxRatio, startYRatio + dy / Math.max(1, frameHeightPx)));
      onChange(Number(nextRatio.toFixed(3)));
    };

    const onUp = () => {
      setDraggingTarget(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const geom = computeBirthdayGeometry(styleConfig);
  const pickerHandleTopPct = Math.max(
    1.5,
    ((evaluatedNow.isCollapsed ? geom.barBounds.y : geom.pickerBounds.y) / FRAME_HEIGHT) * 100 - 3.6
  );
  const okHandleTopPct = Math.max(2, (geom.okRect.y / FRAME_HEIGHT) * 100 - 3.4);
  const showOkHandle = styleConfig.showOkButton && evaluatedNow.collapseProgress < 0.85;
  const showUnderlay = backdrop === 'underlay' && underlay !== null;

  return (
    <div className="preview-column">
      <div className="stage-toolbar">
        <div className="toolbar-group">
          <span style={{ fontWeight: 700, fontSize: 13 }}>预览</span>
        </div>

        <div className="segmented" role="group" aria-label="画布背景预览模式">
          <button
            type="button"
            className={backdrop === 'checker' ? 'active' : ''}
            onClick={() => onBackdropChange('checker')}
          >
            透明
          </button>
          <button
            type="button"
            className={backdrop === 'green' ? 'active' : ''}
            onClick={() => onBackdropChange('green')}
          >
            绿幕
          </button>
          <button
            type="button"
            className={backdrop === 'black' ? 'active' : ''}
            onClick={() => onBackdropChange('black')}
          >
            纯黑
          </button>
          <button
            type="button"
            className={backdrop === 'underlay' ? 'active' : ''}
            onClick={() => onBackdropChange('underlay')}
          >
            底片
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleLoadFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div
        className="stage-viewport"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleLoadFile(f);
        }}
      >
        <div ref={frameRef} className={`phone-frame backdrop-${backdrop}`}>
          {underlay && underlay.kind === 'image' && (
            <img
              src={underlay.url}
              alt="参考底图"
              className="underlay-media"
              style={{
                display: showUnderlay ? 'block' : 'none',
                opacity: underlayOpacity
              }}
            />
          )}
          {underlay && underlay.kind === 'video' && (
            <video
              ref={videoRef}
              src={underlay.url}
              className="underlay-media"
              style={{
                display: showUnderlay ? 'block' : 'none',
                opacity: underlayOpacity
              }}
              playsInline
              muted
              onEnded={() => setUnderlayPlaying(false)}
            />
          )}

          {backdrop === 'underlay' && !underlay && (
            <div className="underlay-empty-overlay">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={15} />
                导入底片
              </button>
            </div>
          )}

          {recordCountdown !== null && (
            <div className="countdown-overlay" aria-live="assertive">
              <div key={recordCountdown} className="countdown-number">
                {recordCountdown}
              </div>
            </div>
          )}

          <button
            type="button"
            className={`kbd-drag-handle ${draggingTarget === 'picker' ? 'dragging' : ''}`}
            style={{ top: `${pickerHandleTopPct}%` }}
            onPointerDown={startVerticalDrag('picker', styleConfig.pickerYRatio, 0.12, 0.85, onPickerYRatioChange)}
            title="上下拖动调整生日输入框位置"
          >
            <GripHorizontal size={14} />
          </button>

          {showOkHandle && (
            <button
              type="button"
              className={`kbd-drag-handle ok-handle ${draggingTarget === 'ok' ? 'dragging' : ''}`}
              style={{ top: `${okHandleTopPct}%` }}
              onPointerDown={startVerticalDrag('ok', styleConfig.okYRatio, 0.18, 0.90, onOkYRatioChange)}
              title="上下拖动调整 OK 按钮位置"
            >
              <GripHorizontal size={13} />
              <span>OK</span>
            </button>
          )}

          <canvas
            ref={canvasRef}
            width={FRAME_WIDTH}
            height={FRAME_HEIGHT}
            className="stage-canvas"
            onPointerDown={handleCanvasPointerDown}
            title={
              isRecording
                ? '录制中：点击 + / - / OK 录入节奏'
                : evaluatedNow.isCollapsed
                  ? '点击结果卡片重新展开'
                  : '点击 + / - 或 OK 预览交互动效'
            }
          />
        </div>
      </div>

      {backdrop === 'underlay' && underlay && (
        <div className="underlay-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {underlay.kind === 'video' && (
              <>
                <button type="button" className="btn btn-sm" onClick={toggleUnderlayPlay}>
                  {underlayPlaying ? <Pause size={13} /> : <Play size={13} />}
                  {underlayPlaying ? '暂停' : '播放'}
                </button>
                <button type="button" className="btn btn-sm" onClick={resetUnderlayTime} title="回到开头">
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${underlayRate === 0.5 ? 'btn-cyan' : ''}`}
                  onClick={() => setUnderlayRate((r) => (r === 1.0 ? 0.5 : 1.0))}
                >
                  {underlayRate}x
                </button>
              </>
            )}
            <button type="button" className="btn btn-sm" onClick={() => fileInputRef.current?.click()}>
              更换
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>透明度</span>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={underlayOpacity}
              onChange={(e) => setUnderlayOpacity(Number(e.target.value))}
              style={{ width: 72 }}
            />
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={handleClearUnderlay}
              title="移除底片"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      )}

      {timelineSlot}
    </div>
  );
};
