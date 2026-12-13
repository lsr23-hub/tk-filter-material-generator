import React, { useRef } from 'react';
import { Pause, Play, Repeat, SkipBack, SkipForward, Square } from 'lucide-react';
import { FRAME_FPS } from '../core/renderer.ts';
import { formatTimecode } from '../core/sequenceDsl.ts';
import type { TimelineEvent } from '../core/types.ts';

interface TimelineBarProps {
  events: TimelineEvent[];
  totalDuration: number;
  currentTime: number;
  isPlaying: boolean;
  loop: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (timeSec: number) => void;
  onToggleLoop: () => void;
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  events,
  totalDuration,
  currentTime,
  isPlaying,
  loop,
  onTogglePlay,
  onStop,
  onSeek,
  onToggleLoop
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const safeTotal = Math.max(0.5, totalDuration);

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(ratio * safeTotal);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    seekFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => seekFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const stepFrame = (deltaFrames: number) => {
    const next = Math.max(0, Math.min(safeTotal, currentTime + deltaFrames / FRAME_FPS));
    onSeek(next);
  };

  const playheadPercent = Math.max(0, Math.min(100, (currentTime / safeTotal) * 100));

  return (
    <div className="timeline-dock">
      <div className="transport-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            className={`btn btn-sm ${isPlaying ? 'btn-cyan' : 'btn-primary'}`}
            onClick={onTogglePlay}
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            {isPlaying ? '暂停' : '播放'}
          </button>
          <button type="button" className="btn btn-sm" onClick={onStop} title="回到开头">
            <Square size={12} />
          </button>
          <button type="button" className="btn btn-sm" onClick={() => stepFrame(-1)} title="后退 1 帧">
            <SkipBack size={12} />
          </button>
          <button type="button" className="btn btn-sm" onClick={() => stepFrame(1)} title="前进 1 帧">
            <SkipForward size={12} />
          </button>
          <button
            type="button"
            className={`btn btn-sm ${loop ? 'btn-cyan' : ''}`}
            onClick={onToggleLoop}
            title="循环播放"
          >
            <Repeat size={12} />
          </button>
        </div>

        <div className="timecode-display">
          {formatTimecode(currentTime)} / {formatTimecode(totalDuration)}
        </div>
      </div>

      <div
        ref={trackRef}
        className="timeline-track-wrap"
        onPointerDown={handlePointerDown}
        title="点击或拖拽时间轴跳转"
      >
        <div className="timeline-segments">
          {events.length === 0 ? (
            <div className="timeline-seg pause" style={{ width: '100%' }}>
              暂无序列
            </div>
          ) : (
            events.map((ev) => {
              const widthPct = (ev.duration / safeTotal) * 100;
              const isActive = currentTime >= ev.startTime && currentTime < ev.endTime;
              return (
                <div
                  key={ev.id}
                  className={`timeline-seg ${ev.type} ${isActive ? 'active' : ''}`}
                  style={{ width: `${widthPct}%` }}
                  title={`${ev.type === 'key' ? ev.keyId : '停顿'} · ${ev.duration}s`}
                >
                  {ev.type === 'key' ? (ev.keyId === 'BACK' ? '⌫' : ev.keyId) : ''}
                </div>
              );
            })
          )}
        </div>

        <div className="timeline-playhead" style={{ left: `${playheadPercent}%` }} />
      </div>
    </div>
  );
};
