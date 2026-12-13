import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Film, Gauge, Palette, Volume2 } from 'lucide-react';
import type { ExportFileEntry, StudioTab } from '../../components/ControlPanel.tsx';
import { TimelineBar, type TimelineBarItem } from '../../components/TimelineBar.tsx';
import { ProgressControlPanel } from '../../components/progress/ProgressControlPanel.tsx';
import { ProgressPreviewStage } from '../../components/progress/ProgressPreviewStage.tsx';
import { ProgressSequenceEditor } from '../../components/progress/ProgressSequenceEditor.tsx';
import { runCustomVideoExport, type ExportProgress, type ExportResult } from '../../core/exporter.ts';
import {
  extractProgressAudioCues,
  progressSfxPlayer,
  renderProgressTimelineWav
} from '../../core/progress/progressAudio.ts';
import {
  compileProgressDsl,
  composeFullProgressTimeline,
  DEFAULT_PROGRESS_SEQUENCE,
  DEFAULT_PROGRESS_TICKS,
  formatProgressShortLabel
} from '../../core/progress/progressDsl.ts';
import {
  BUILT_IN_PROGRESS_PRESETS,
  DEFAULT_PROGRESS_SFX_CONFIG,
  loadLastProgressState,
  loadProgressUserPresets,
  saveLastProgressState,
  saveProgressUserPresets
} from '../../core/progress/progressPresets.ts';
import {
  DEFAULT_PROGRESS_STYLE_CONFIG,
  preloadProgressTickImages,
  PURE_IMAGE_DEFAULT_SIZE,
  PURE_IMAGE_MAX_SIZE,
  PURE_IMAGE_MIN_SIZE,
  renderProgressFrame
} from '../../core/progress/progressRenderer.ts';
import type {
  ProgressPreset,
  ProgressSfxConfig,
  ProgressSfxPresetId,
  ProgressStyleConfig,
  ProgressTickItem
} from '../../core/progress/progressTypes.ts';
import { formatSeconds } from '../../core/sequenceDsl.ts';
import type { ExportFormat, PreviewBackdrop } from '../../core/types.ts';

interface ProgressWorkspaceProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  serverOnline: boolean;
  recentExports: ExportFileEntry[];
  onRefreshServerStatus: () => Promise<void>;
}

export const ProgressWorkspace: React.FC<ProgressWorkspaceProps> = ({
  activeTab,
  onTabChange,
  serverOnline,
  recentExports,
  onRefreshServerStatus
}) => {
  const initialSaved = useMemo(() => loadLastProgressState(), []);

  const [ticks, setTicks] = useState<ProgressTickItem[]>(() =>
    initialSaved?.ticks && initialSaved.ticks.length >= 2
      ? initialSaved.ticks
      : DEFAULT_PROGRESS_TICKS
  );
  const [sequenceText, setSequenceText] = useState<string>(
    initialSaved?.sequenceText ?? DEFAULT_PROGRESS_SEQUENCE
  );
  const [leadPauseSec, setLeadPauseSec] = useState<number>(
    initialSaved?.leadPauseSec ?? 0.35
  );
  const [tailPauseSec, setTailPauseSec] = useState<number>(
    initialSaved?.tailPauseSec ?? 0.8
  );
  const [styleConfig, setStyleConfig] = useState<ProgressStyleConfig>(() => {
    const merged: ProgressStyleConfig = {
      ...DEFAULT_PROGRESS_STYLE_CONFIG,
      ...(initialSaved?.style ?? {})
    };
    const validMode =
      merged.tickLabelMode === 'text' ||
      merged.tickLabelMode === 'image' ||
      merged.tickLabelMode === 'text-image'
        ? merged.tickLabelMode
        : 'text-image';
    const clampedPureSize = Math.max(
      PURE_IMAGE_MIN_SIZE,
      Math.min(PURE_IMAGE_MAX_SIZE, merged.tickPureImageSize ?? PURE_IMAGE_DEFAULT_SIZE)
    );
    return {
      ...merged,
      tickLabelMode: validMode,
      tickPureImageSize: clampedPureSize
    };
  });
  const [sfxConfig, setSfxConfig] = useState<ProgressSfxConfig>(() => ({
    ...DEFAULT_PROGRESS_SFX_CONFIG,
    ...(initialSaved?.sfx ?? {})
  }));

  const [backdrop, setBackdrop] = useState<PreviewBackdrop>('checker');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loop, setLoop] = useState<boolean>(false);
  const [overridePercent, setOverridePercent] = useState<number | null>(null);

  const [userPresets, setUserPresets] = useState<ProgressPreset[]>(() => loadProgressUserPresets());
  const allPresets = useMemo(
    () => [...BUILT_IN_PROGRESS_PRESETS, ...userPresets],
    [userPresets]
  );

  const [exportFormat, setExportFormat] = useState<ExportFormat>('mov-alpha');
  const [exportFilename, setExportFilename] = useState<string>('抖音进度条素材');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [lastExportResult, setLastExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const middleParseResult = useMemo(
    () => compileProgressDsl(sequenceText, 2.0),
    [sequenceText]
  );

  const parseResult = useMemo(
    () => composeFullProgressTimeline(middleParseResult, leadPauseSec, tailPauseSec),
    [middleParseResult, leadPauseSec, tailPauseSec]
  );

  const audioCues = useMemo(
    () => extractProgressAudioCues(parseResult.events, ticks, styleConfig),
    [parseResult.events, ticks, styleConfig]
  );

  const timelineItems: TimelineBarItem[] = useMemo(
    () =>
      parseResult.events.map((ev) => ({
        id: ev.id,
        kind: ev.type === 'move' ? 'action' : 'pause',
        label: ev.type === 'move' ? formatProgressShortLabel(ev) : '',
        title:
          ev.type === 'move'
            ? `涨到 ${ev.toPercent}% · ${ev.duration}s`
            : `停顿 · ${ev.duration}s`,
        startTime: ev.startTime,
        duration: ev.duration,
        endTime: ev.endTime
      })),
    [parseResult.events]
  );

  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const sfxConfigRef = useRef(sfxConfig);
  sfxConfigRef.current = sfxConfig;
  const loopRef = useRef(loop);
  loopRef.current = loop;

  useEffect(() => {
    saveLastProgressState({
      ticks,
      sequenceText,
      leadPauseSec,
      tailPauseSec,
      style: styleConfig,
      sfx: sfxConfig
    });
  }, [ticks, sequenceText, leadPauseSec, tailPauseSec, styleConfig, sfxConfig]);

  useEffect(() => {
    if (currentTime > parseResult.totalDuration && !isPlaying) {
      setCurrentTime(Math.max(0, parseResult.totalDuration));
    }
  }, [parseResult.totalDuration, currentTime, isPlaying]);

  const playLastTimeRef = useRef<number>(currentTime);
  const playedCueIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isPlaying) return;
    const total = parseResult.totalDuration;
    if (total <= 0) {
      setIsPlaying(false);
      return;
    }

    let rafId = 0;
    let lastPerf = performance.now();
    const startAt = currentTimeRef.current;

    playedCueIdsRef.current.clear();
    for (const cue of audioCues) {
      if (cue.timeSec < startAt - 0.01) {
        playedCueIdsRef.current.add(cue.id);
      }
    }
    playLastTimeRef.current = startAt;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastPerf) / 1000);
      lastPerf = now;

      let nextTime = playLastTimeRef.current + dt;
      if (nextTime >= total) {
        if (loopRef.current) {
          nextTime = 0;
          playedCueIdsRef.current.clear();
        } else {
          setCurrentTime(total);
          setIsPlaying(false);
          return;
        }
      }

      const activeSfx = sfxConfigRef.current;
      if (activeSfx.enabled && activeSfx.volume > 0.001) {
        for (const cue of audioCues) {
          if (!playedCueIdsRef.current.has(cue.id) && nextTime >= cue.timeSec) {
            playedCueIdsRef.current.add(cue.id);
            progressSfxPlayer.playCue(
              activeSfx.presetId,
              activeSfx.volume,
              cue.kind,
              cue.ratio01
            );
          }
        }
      }

      playLastTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, parseResult.totalDuration, audioCues]);

  const handleTogglePlay = () => {
    setOverridePercent(null);
    if (!isPlaying && currentTime >= parseResult.totalDuration - 0.01) {
      setCurrentTime(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleStop = () => {
    setIsPlaying(false);
    setOverridePercent(null);
    setCurrentTime(0);
  };

  const handleSeek = (t: number) => {
    setIsPlaying(false);
    setOverridePercent(null);
    setCurrentTime(t);
  };

  const handleQuickApply = useCallback((targetPercent: number, durationSec: number) => {
    setIsPlaying(false);
    setOverridePercent(null);
    const pctStr = formatSeconds(Math.max(0, Math.min(100, Math.round(targetPercent))));
    const durStr = formatSeconds(Math.max(0.1, Math.min(30, durationSec)));
    setSequenceText(`to${pctStr}:${durStr}`);
    // Jump preview to the settled final frame when adjusting target, or let user hit Play
    setCurrentTime(leadPauseSec + Number(durStr));
  }, [leadPauseSec]);

  const handlePickTubePercent = useCallback(
    (percent: number) => {
      setIsPlaying(false);
      setOverridePercent(null);
      const lastMove = middleParseResult.moveEvents[middleParseResult.moveEvents.length - 1];
      const dur = lastMove ? lastMove.duration : 2.0;
      const pctStr = formatSeconds(percent);
      const durStr = formatSeconds(dur);
      if (middleParseResult.events.length <= 1) {
        setSequenceText(`to${pctStr}:${durStr}`);
        setCurrentTime(leadPauseSec + dur);
      } else {
        setOverridePercent(percent);
      }
    },
    [middleParseResult, leadPauseSec]
  );

  const handleAppendToken = useCallback((token: string) => {
    setOverridePercent(null);
    setSequenceText((prev) => {
      const trimmed = prev.replace(/[\s;,]+$/g, '');
      if (!trimmed) return token;
      return `${trimmed};${token}`;
    });
  }, []);

  const handleStartExport = async () => {
    if (isExporting) return;
    setIsPlaying(false);
    setOverridePercent(null);
    setExportError(null);
    setLastExportResult(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);

    try {
      await preloadProgressTickImages(ticks);

      const safeDuration = Math.max(0.5, parseResult.totalDuration);
      const hasAudio =
        sfxConfig.enabled &&
        sfxConfig.volume > 0.001 &&
        parseResult.events.some((e) => e.type === 'move');
      const wavBytes = hasAudio
        ? renderProgressTimelineWav(parseResult.events, ticks, styleConfig, safeDuration, sfxConfig)
        : null;

      const result = await runCustomVideoExport({
        renderFrameAtTime: (ctx, timeSec, frameBackdrop, duration) => {
          renderProgressFrame(ctx, styleConfig, ticks, parseResult.events, timeSec, {
            backdrop: frameBackdrop,
            totalDuration: duration
          });
        },
        wavBytes,
        totalDuration: safeDuration,
        format: exportFormat,
        filename: exportFilename,
        signal: controller.signal,
        onProgress: setExportProgress
      });
      setLastExportResult(result);
      await onRefreshServerStatus();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleSavePreset = (name: string) => {
    const next: ProgressPreset = {
      id: `prog-user-${Date.now()}`,
      name,
      style: { ...styleConfig },
      sfx: { ...sfxConfig }
    };
    const updated = [next, ...userPresets];
    setUserPresets(updated);
    saveProgressUserPresets(updated);
  };

  const handleDeletePreset = (id: string) => {
    const updated = userPresets.filter((p) => p.id !== id);
    setUserPresets(updated);
    saveProgressUserPresets(updated);
  };

  const handleApplyPreset = (preset: ProgressPreset) => {
    setOverridePercent(null);
    setStyleConfig({ ...DEFAULT_PROGRESS_STYLE_CONFIG, ...preset.style });
    if (preset.sfx) {
      setSfxConfig({ ...DEFAULT_PROGRESS_SFX_CONFIG, ...preset.sfx });
    }
    if (preset.sequenceText) {
      setSequenceText(preset.sequenceText);
    }
  };

  return (
    <main className="studio-workspace">
      <ProgressPreviewStage
        styleConfig={styleConfig}
        ticks={ticks}
        events={parseResult.events}
        totalDuration={parseResult.totalDuration}
        currentTime={currentTime}
        isPlaying={isPlaying}
        backdrop={backdrop}
        overridePercent={overridePercent}
        onBackdropChange={setBackdrop}
        onPositionChange={(xRatio, yRatio) =>
          setStyleConfig((s) => ({ ...s, xRatio, yRatio }))
        }
        onPickTubePercent={handlePickTubePercent}
        timelineSlot={
          <TimelineBar
            items={timelineItems}
            totalDuration={parseResult.totalDuration}
            currentTime={currentTime}
            isPlaying={isPlaying}
            loop={loop}
            onTogglePlay={handleTogglePlay}
            onStop={handleStop}
            onSeek={handleSeek}
            onToggleLoop={() => setLoop((l) => !l)}
          />
        }
      />

      <section className="editor-column">
        <nav className="step-tabs" aria-label="制作步骤">
          <button
            type="button"
            className={`step-tab ${activeTab === 'sequence' ? 'active' : ''}`}
            onClick={() => onTabChange('sequence')}
          >
            <Gauge size={15} />
            <span>① 编排</span>
          </button>
          <button
            type="button"
            className={`step-tab ${activeTab === 'style' ? 'active' : ''}`}
            onClick={() => onTabChange('style')}
          >
            <Palette size={15} />
            <span>② 样式</span>
          </button>
          <button
            type="button"
            className={`step-tab ${activeTab === 'audio' ? 'active' : ''}`}
            onClick={() => onTabChange('audio')}
          >
            <Volume2 size={15} />
            <span>③ 音效</span>
          </button>
          <button
            type="button"
            className={`step-tab ${activeTab === 'export' ? 'active' : ''}`}
            onClick={() => onTabChange('export')}
          >
            <Film size={15} />
            <span>④ 导出</span>
          </button>
        </nav>

        <div className="editor-scroll">
          {activeTab === 'sequence' ? (
            <ProgressSequenceEditor
              ticks={ticks}
              showTicks={styleConfig.showTicks}
              tickLabelMode={styleConfig.tickLabelMode}
              tickPureImageSize={styleConfig.tickPureImageSize}
              easing={styleConfig.easing}
              sequenceText={sequenceText}
              middleEvents={middleParseResult.events}
              parseResult={parseResult}
              leadPauseSec={leadPauseSec}
              tailPauseSec={tailPauseSec}
              onTicksChange={setTicks}
              onShowTicksChange={(showTicks) => setStyleConfig((s) => ({ ...s, showTicks }))}
              onTickLabelModeChange={(tickLabelMode) =>
                setStyleConfig((s) => ({ ...s, tickLabelMode }))
              }
              onTickPureImageSizeChange={(tickPureImageSize) =>
                setStyleConfig((s) => ({ ...s, tickPureImageSize }))
              }
              onEasingChange={(easing) => setStyleConfig((s) => ({ ...s, easing }))}
              onQuickApply={handleQuickApply}
              onSequenceChange={(next) => {
                setOverridePercent(null);
                setSequenceText(next);
              }}
              onLeadPauseChange={setLeadPauseSec}
              onTailPauseChange={setTailPauseSec}
              onAppendToken={handleAppendToken}
            />
          ) : (
            <ProgressControlPanel
              activeTab={activeTab}
              styleConfig={styleConfig}
              sfxConfig={sfxConfig}
              totalDuration={parseResult.totalDuration}
              exportFormat={exportFormat}
              exportFilename={exportFilename}
              isExporting={isExporting}
              exportProgress={exportProgress}
              lastExportResult={lastExportResult}
              exportError={exportError}
              recentExports={recentExports}
              serverOnline={serverOnline}
              presets={allPresets}
              onStyleChange={(patch) => setStyleConfig((s) => ({ ...s, ...patch }))}
              onResetStyle={() => setStyleConfig({ ...DEFAULT_PROGRESS_STYLE_CONFIG })}
              onPreviewPlay={() => {
                setOverridePercent(null);
                setCurrentTime(0);
                setIsPlaying(true);
              }}
              onSfxChange={(patch) => setSfxConfig((s) => ({ ...s, ...patch }))}
              onAuditionSfx={(presetId: ProgressSfxPresetId) => {
                progressSfxPlayer.audition(presetId, sfxConfig.volume);
              }}
              onApplyPreset={handleApplyPreset}
              onSavePreset={handleSavePreset}
              onDeletePreset={handleDeletePreset}
              onExportFormatChange={setExportFormat}
              onExportFilenameChange={setExportFilename}
              onStartExport={handleStartExport}
              onCancelExport={handleCancelExport}
              onOpenOutputFolder={() => {
                void fetch('/api/open-output', { method: 'POST' });
              }}
            />
          )}
        </div>
      </section>
    </main>
  );
};
