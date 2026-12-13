import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, ImagePlus, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import {
  computeKeyboardGeometry,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  hitTestKey,
  renderFrame
} from '../core/renderer.ts';
import type {
  KeyId,
  KeyboardStyleConfig,
  ManualTriggerEvent,
  PreviewBackdrop,
  TimelineEvent
} from '../core/types.ts';

interface UnderlayMedia {
  url: string;
  kind: 'video' | 'image';
  name: string;
}

interface PreviewStageProps {
  styleConfig: KeyboardStyleConfig;
  events: TimelineEvent[];
  totalDuration: number;
  currentTime: number;
  isPlaying: boolean;
  backdrop: PreviewBackdrop;
  isRecording: boolean;
  recordCountdown: number | null;
  manualTrigger: ManualTriggerEvent | null;
  overrideInputText?: string | null;
  onBackdropChange: (b: PreviewBackdrop) => void;
  onKeyTrigger: (keyId: KeyId) => void;
  onYRatioChange: (yRatio: number) => void;
  timelineSlot?: React.ReactNode;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  styleConfig,
  events,
  totalDuration,
  currentTime,
  isPlaying,
  backdrop,
  isRecording,
  recordCountdown,
  manualTrigger,
  overrideInputText,
  onBackdropChange,
  onKeyTrigger,
  onYRatioChange,
  timelineSlot
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDraggingKbd, setIsDraggingKbd] = useState(false);

  // Optional reference underlay (only displayed when backdrop === 'underlay')
  const [underlay, setUnderlay] = useState<UnderlayMedia | null>(null);
  const [underlayOpacity, setUnderlayOpacity] = useState(1.0);
  const [underlayRate, setUnderlayRate] = useState<0.5 | 1.0>(1.0);
  const [underlayPlaying, setUnderlayPlaying] = useState(false);

  // Latest render dependencies stored in refs so manualTrigger animation loop never stutters
  const latestRenderStateRef = useRef({
    styleConfig,
    events,
    totalDuration,
    currentTime,
    overrideInputText
  });
  latestRenderStateRef.current = {
    styleConfig,
    events,
    totalDuration,
    currentTime,
    overrideInputText
  };

  // Render resting / timeline-driven frame whenever timeline or style changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderFrame(ctx, styleConfig, events, currentTime, {
      backdrop: 'transparent',
      totalDuration,
      manualKeyEffect: null,
      overrideInputText
    });
  }, [styleConfig, events, currentTime, totalDuration, overrideInputText]);

  // Smooth 60fps animation loop for manual key clicks / recording strokes / style previews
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
        renderFrame(ctx, latest.styleConfig, latest.events, latest.currentTime, {
          backdrop: 'transparent',
          totalDuration: latest.totalDuration,
          manualKeyEffect: null,
          overrideInputText: latest.overrideInputText
        });
        return;
      }

      const progress = Math.max(0, Math.min(1, elapsed / Math.max(0.05, manualTrigger.duration)));
      renderFrame(ctx, latest.styleConfig, latest.events, latest.currentTime, {
        backdrop: 'transparent',
        totalDuration: latest.totalDuration,
        manualKeyEffect: {
          keyId: manualTrigger.keyId,
          progress,
          duration: manualTrigger.duration
        },
        overrideInputText: latest.overrideInputText
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [manualTrigger]);

  // Cleanup blob URL on unmount or replace
  useEffect(() => {
    return () => {
      if (underlay?.url) {
        URL.revokeObjectURL(underlay.url);
      }
    };
  }, [underlay]);

  // Sync underlay video with studio playback when playing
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

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const logicalX = ((e.clientX - rect.left) / rect.width) * FRAME_WIDTH;
    const logicalY = ((e.clientY - rect.top) / rect.height) * FRAME_HEIGHT;

    const geom = computeKeyboardGeometry(styleConfig);
    const hit = hitTestKey(logicalX, logicalY, geom);
    if (!hit) return;

    onKeyTrigger(hit.def.id);
  };

  const handleDragPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const frameEl = frameRef.current;
    if (!frameEl) return;

    setIsDraggingKbd(true);
    const startClientY = e.clientY;
    const startYRatio = styleConfig.yRatio;
    const frameHeightPx = frameEl.getBoundingClientRect().height;

    const onMove = (moveEv: PointerEvent) => {
      const dy = moveEv.clientY - startClientY;
      const nextRatio = Math.max(0.22, Math.min(0.86, startYRatio + dy / Math.max(1, frameHeightPx)));
      onYRatioChange(Number(nextRatio.toFixed(3)));
    };

    const onUp = () => {
      setIsDraggingKbd(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const geom = computeKeyboardGeometry(styleConfig);
  const handleTopPercent = Math.max(2, (geom.bounds.y / FRAME_HEIGHT) * 100 - 3.8);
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
            className={`kbd-drag-handle ${isDraggingKbd ? 'dragging' : ''}`}
            style={{ top: `${handleTopPercent}%` }}
            onPointerDown={handleDragPointerDown}
            title="上下拖动调整键盘位置"
          >
            <GripHorizontal size={14} />
          </button>

          <canvas
            ref={canvasRef}
            width={FRAME_WIDTH}
            height={FRAME_HEIGHT}
            className="stage-canvas"
            onPointerDown={handleCanvasPointerDown}
            title={isRecording ? '录制中' : '点击按键试看特效'}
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
