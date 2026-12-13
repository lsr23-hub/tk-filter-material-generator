import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Move, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import {
  computeProgressGeometry,
  renderProgressFrame
} from '../../core/progress/progressRenderer.ts';
import type {
  ProgressStyleConfig,
  ProgressTickItem,
  ProgressTimelineEvent
} from '../../core/progress/progressTypes.ts';
import { FRAME_HEIGHT, FRAME_WIDTH } from '../../core/renderer.ts';
import type { PreviewBackdrop } from '../../core/types.ts';

interface UnderlayMedia {
  url: string;
  kind: 'video' | 'image';
  name: string;
}

interface ProgressPreviewStageProps {
  styleConfig: ProgressStyleConfig;
  ticks: ProgressTickItem[];
  events: ProgressTimelineEvent[];
  totalDuration: number;
  currentTime: number;
  isPlaying: boolean;
  backdrop: PreviewBackdrop;
  overridePercent: number | null;
  onBackdropChange: (b: PreviewBackdrop) => void;
  onPositionChange: (xRatio: number, yRatio: number) => void;
  onPickTubePercent: (percent: number) => void;
  timelineSlot?: React.ReactNode;
}

export const ProgressPreviewStage: React.FC<ProgressPreviewStageProps> = ({
  styleConfig,
  ticks,
  events,
  totalDuration,
  currentTime,
  isPlaying,
  backdrop,
  overridePercent,
  onBackdropChange,
  onPositionChange,
  onPickTubePercent,
  timelineSlot
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDraggingBar, setIsDraggingBar] = useState(false);
  const [imageLoadNonce, setImageLoadNonce] = useState(0);

  const [underlay, setUnderlay] = useState<UnderlayMedia | null>(null);
  const [underlayOpacity, setUnderlayOpacity] = useState(1.0);
  const [underlayRate, setUnderlayRate] = useState<0.5 | 1.0>(1.0);
  const [underlayPlaying, setUnderlayPlaying] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderProgressFrame(ctx, styleConfig, ticks, events, currentTime, {
      backdrop: 'transparent',
      totalDuration,
      overridePercent,
      onImageLoaded: () => setImageLoadNonce((n) => n + 1)
    });
  }, [styleConfig, ticks, events, currentTime, totalDuration, overridePercent, imageLoadNonce]);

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
    } else if (!underlayPlaying && Math.abs(vid.currentTime - currentTime) > 0.08) {
      vid.currentTime = Math.min(currentTime, vid.duration || currentTime);
    }
  }, [isPlaying, currentTime, underlay, underlayRate, underlayPlaying]);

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
    if (isPlaying) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const logicalX = ((e.clientX - rect.left) / rect.width) * FRAME_WIDTH;
    const logicalY = ((e.clientY - rect.top) / rect.height) * FRAME_HEIGHT;

    const geom = computeProgressGeometry(styleConfig, ticks);
    const hitTube =
      logicalX >= geom.tubeRect.x - 18 &&
      logicalX <= geom.tubeRect.x + geom.tubeRect.width + 18 &&
      logicalY >= geom.tubeRect.y - 10 &&
      logicalY <= geom.tubeRect.y + geom.tubeRect.height + 10;
    if (!hitTube) return;

    const span = Math.max(10, geom.railBottomY - geom.railTopY);
    const pct = Math.round(
      Math.max(0, Math.min(100, ((geom.railBottomY - logicalY) / span) * 100))
    );
    onPickTubePercent(pct);
  };

  const handleDragPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const frameEl = frameRef.current;
    if (!frameEl) return;

    setIsDraggingBar(true);
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startXRatio = styleConfig.xRatio;
    const startYRatio = styleConfig.yRatio;
    const frameRect = frameEl.getBoundingClientRect();

    const onMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - startClientX;
      const dy = moveEv.clientY - startClientY;
      const nextX = Math.max(
        0.22,
        Math.min(0.84, startXRatio + dx / Math.max(1, frameRect.width))
      );
      const nextY = Math.max(
        0.22,
        Math.min(0.78, startYRatio + dy / Math.max(1, frameRect.height))
      );
      onPositionChange(Number(nextX.toFixed(3)), Number(nextY.toFixed(3)));
    };

    const onUp = () => {
      setIsDraggingBar(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const geom = computeProgressGeometry(styleConfig, ticks);
  const handleTopPct = Math.max(1.5, (geom.tubeRect.y / FRAME_HEIGHT) * 100 - 3.6);
  const handleLeftPct = Math.max(15, Math.min(88, (geom.centerX / FRAME_WIDTH) * 100));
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

          <button
            type="button"
            className={`kbd-drag-handle move-2d ${isDraggingBar ? 'dragging' : ''}`}
            style={{ top: `${handleTopPct}%`, left: `${handleLeftPct}%` }}
            onPointerDown={handleDragPointerDown}
            title="拖动调整进度条位置"
          >
            <Move size={13} />
          </button>

          <canvas
            ref={canvasRef}
            width={FRAME_WIDTH}
            height={FRAME_HEIGHT}
            className="stage-canvas"
            onPointerDown={handleCanvasPointerDown}
            title="点击进度条管身可直接预览并定位终点"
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
