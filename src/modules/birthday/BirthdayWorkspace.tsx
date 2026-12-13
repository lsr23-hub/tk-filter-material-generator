import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Film, Palette, Volume2 } from 'lucide-react';
import type { ExportFileEntry, StudioTab } from '../../components/ControlPanel.tsx';
import { TimelineBar, type TimelineBarItem } from '../../components/TimelineBar.tsx';
import { BirthdayControlPanel } from '../../components/birthday/BirthdayControlPanel.tsx';
import { BirthdayPreviewStage } from '../../components/birthday/BirthdayPreviewStage.tsx';
import { BirthdaySequenceEditor } from '../../components/birthday/BirthdaySequenceEditor.tsx';
import { liveSfxPlayer, renderBirthdayTimelineWav } from '../../core/audioSynth.ts';
import {
  applyBirthdayAction,
  clampDateValue,
  compileBirthdayDsl,
  composeFullBirthdayTimeline,
  DEFAULT_BIRTHDAY_SEQUENCE,
  DEFAULT_INITIAL_DATE,
  DEFAULT_TARGET_DATE,
  deriveAutoInitialDate,
  formatBirthdayShortLabel,
  generateBirthdaySequence
} from '../../core/birthday/birthdayDsl.ts';
import {
  BUILT_IN_BIRTHDAY_PRESETS,
  loadBirthdayUserPresets,
  loadLastBirthdayState,
  saveBirthdayUserPresets,
  saveLastBirthdayState
} from '../../core/birthday/birthdayPresets.ts';
import {
  computeBirthdayStateAtTime,
  DEFAULT_BIRTHDAY_STYLE_CONFIG,
  renderBirthdayFrame
} from '../../core/birthday/birthdayRenderer.ts';
import type {
  BirthdayActionId,
  BirthdayManualTrigger,
  BirthdayPreset,
  BirthdayStyleConfig,
  DateValue
} from '../../core/birthday/birthdayTypes.ts';
import { runCustomVideoExport, type ExportProgress, type ExportResult } from '../../core/exporter.ts';
import { DEFAULT_SFX_CONFIG } from '../../core/presets.ts';
import { formatSeconds } from '../../core/sequenceDsl.ts';
import type {
  ExportFormat,
  PreviewBackdrop,
  SfxConfig,
  SfxPresetId
} from '../../core/types.ts';

interface BirthdayWorkspaceProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  serverOnline: boolean;
  recentExports: ExportFileEntry[];
  onRefreshServerStatus: () => Promise<void>;
}

export const BirthdayWorkspace: React.FC<BirthdayWorkspaceProps> = ({
  activeTab,
  onTabChange,
  serverOnline,
  recentExports,
  onRefreshServerStatus
}) => {
  const initialSaved = useMemo(() => loadLastBirthdayState(), []);

  const [styleConfig, setStyleConfig] = useState<BirthdayStyleConfig>(() => {
    const merged: BirthdayStyleConfig = {
      ...DEFAULT_BIRTHDAY_STYLE_CONFIG,
      ...(initialSaved?.style ?? {})
    };
    return {
      ...merged,
      dateFormat: merged.dateFormat === 'num' ? 'num' : 'en'
    };
  });
  const [initialDate, setInitialDate] = useState<DateValue>(() =>
    clampDateValue(
      initialSaved?.initialDate ?? DEFAULT_INITIAL_DATE,
      styleConfig.minYear,
      styleConfig.maxYear
    )
  );
  const [targetDate, setTargetDate] = useState<DateValue>(() =>
    clampDateValue(
      initialSaved?.targetDate ?? DEFAULT_TARGET_DATE,
      styleConfig.minYear,
      styleConfig.maxYear
    )
  );
  const [autoInitialDate, setAutoInitialDate] = useState<boolean>(
    initialSaved?.autoInitialDate ?? false
  );
  const [sequenceText, setSequenceText] = useState<string>(
    initialSaved?.sequenceText ?? DEFAULT_BIRTHDAY_SEQUENCE
  );
  const [leadPauseSec, setLeadPauseSec] = useState<number>(
    initialSaved?.leadPauseSec ?? 0.5
  );
  const [tailPauseSec, setTailPauseSec] = useState<number>(
    initialSaved?.tailPauseSec ?? 0.8
  );
  const [defaultStepDuration, setDefaultStepDuration] = useState<number>(
    initialSaved?.defaultStepDuration ?? 0.35
  );
  const [sfxConfig, setSfxConfig] = useState<SfxConfig>(() => ({
    ...DEFAULT_SFX_CONFIG,
    ...(initialSaved?.sfx ?? {})
  }));

  const [backdrop, setBackdrop] = useState<PreviewBackdrop>('checker');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loop, setLoop] = useState<boolean>(false);
  const [manualTrigger, setManualTrigger] = useState<BirthdayManualTrigger | null>(null);
  const [manualDate, setManualDate] = useState<DateValue | null>(null);
  const [manualCollapsed, setManualCollapsed] = useState<boolean | null>(null);

  const [recordCountdown, setRecordCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingElapsedSec, setRecordingElapsedSec] = useState<number>(0);
  const countdownTimersRef = useRef<number[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const recordCursorSecRef = useRef<number>(0);
  const recordedTokensRef = useRef<string[]>([]);

  const [userPresets, setUserPresets] = useState<BirthdayPreset[]>(() => loadBirthdayUserPresets());
  const allPresets = useMemo(() => [...BUILT_IN_BIRTHDAY_PRESETS, ...userPresets], [userPresets]);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('mov-alpha');
  const [exportFilename, setExportFilename] = useState<string>('抖音生日选择素材');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [lastExportResult, setLastExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const middleParseResult = useMemo(
    () => compileBirthdayDsl(sequenceText, defaultStepDuration),
    [sequenceText, defaultStepDuration]
  );

  const parseResult = useMemo(
    () => composeFullBirthdayTimeline(middleParseResult, leadPauseSec, tailPauseSec),
    [middleParseResult, leadPauseSec, tailPauseSec]
  );

  const timelineItems: TimelineBarItem[] = useMemo(
    () =>
      parseResult.events.map((ev) => ({
        id: ev.id,
        kind: ev.type === 'action' ? 'action' : 'pause',
        label: ev.type === 'action' ? formatBirthdayShortLabel(ev.action) : '',
        title: `${ev.type === 'action' ? formatBirthdayShortLabel(ev.action) : '停顿'} · ${ev.duration}s`,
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
    saveLastBirthdayState({
      initialDate,
      targetDate,
      autoInitialDate,
      sequenceText,
      leadPauseSec,
      tailPauseSec,
      defaultStepDuration,
      style: styleConfig,
      sfx: sfxConfig
    });
  }, [
    initialDate,
    targetDate,
    autoInitialDate,
    sequenceText,
    leadPauseSec,
    tailPauseSec,
    defaultStepDuration,
    styleConfig,
    sfxConfig
  ]);

  useEffect(() => {
    if (currentTime > parseResult.totalDuration && !isPlaying) {
      setCurrentTime(Math.max(0, parseResult.totalDuration));
    }
  }, [parseResult.totalDuration, currentTime, isPlaying]);

  useEffect(() => {
    if (!isRecording) {
      setRecordingElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setRecordingElapsedSec((performance.now() - recordStartPerfRef.current) / 1000);
    }, 50);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const playLastTimeRef = useRef<number>(currentTime);
  const playedEventIdsRef = useRef<Set<string>>(new Set());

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

    playedEventIdsRef.current.clear();
    for (const ev of parseResult.events) {
      if (ev.type === 'action' && ev.startTime < startAt - 0.01) {
        playedEventIdsRef.current.add(ev.id);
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
          playedEventIdsRef.current.clear();
        } else {
          setCurrentTime(total);
          setIsPlaying(false);
          return;
        }
      }

      const activeSfx = sfxConfigRef.current;
      if (activeSfx.enabled && activeSfx.volume > 0.001) {
        for (const ev of parseResult.events) {
          if (
            ev.type === 'action' &&
            ev.action &&
            !playedEventIdsRef.current.has(ev.id) &&
            nextTime >= ev.startTime
          ) {
            playedEventIdsRef.current.add(ev.id);
            liveSfxPlayer.playBirthdayAction(activeSfx.presetId, activeSfx.volume, ev.action);
          }
        }
      }

      playLastTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, parseResult.events, parseResult.totalDuration]);

  const clearIdleOverrides = useCallback(() => {
    setManualDate(null);
    setManualCollapsed(null);
  }, []);

  const handleActionTrigger = useCallback(
    (action: BirthdayActionId) => {
      if (sfxConfig.enabled) {
        liveSfxPlayer.playBirthdayAction(sfxConfig.presetId, sfxConfig.volume, action);
      }

      if (isRecording) {
        const prevState = computeBirthdayStateAtTime(
          parseResult.events,
          initialDate,
          Number.POSITIVE_INFINITY,
          styleConfig
        );
        const baseDate = manualDate ?? prevState.date;
        const nextDate = applyBirthdayAction(baseDate, action, styleConfig.minYear, styleConfig.maxYear);

        if (action === 'OK') {
          setManualCollapsed(true);
          setManualTrigger({
            action: 'OK',
            startedAt: performance.now(),
            duration: styleConfig.collapseDuration + 0.14,
            prevDate: baseDate,
            nextDate: baseDate,
            targetCollapsed: true,
            nonce: Date.now() + Math.random()
          });
        } else {
          setManualDate(nextDate);
          setManualTrigger({
            action,
            startedAt: performance.now(),
            duration: Math.max(0.32, defaultStepDuration),
            prevDate: baseDate,
            nextDate,
            nonce: Date.now() + Math.random()
          });
        }

        const dur = action === 'OK' ? Math.max(0.65, styleConfig.collapseDuration + 0.2) : defaultStepDuration;
        const nowSec = (performance.now() - recordStartPerfRef.current) / 1000;
        const gap = nowSec - recordCursorSecRef.current;

        if (gap >= 0.06) {
          recordedTokensRef.current.push(`pause${formatSeconds(gap)}`);
          recordCursorSecRef.current += Math.round(gap * 1000) / 1000;
        }
        recordedTokensRef.current.push(`${action}${formatSeconds(dur)}`);
        recordCursorSecRef.current += dur;
        setSequenceText(recordedTokensRef.current.join(';'));
        return;
      }

      if (isPlaying) return;

      const timelineNow = computeBirthdayStateAtTime(
        parseResult.events,
        initialDate,
        currentTimeRef.current,
        styleConfig
      );
      const baseDate = manualDate ?? timelineNow.date;

      if (action === 'OK') {
        setManualDate(baseDate);
        setManualCollapsed(true);
        setManualTrigger({
          action: 'OK',
          startedAt: performance.now(),
          duration: styleConfig.collapseDuration + 0.14,
          prevDate: baseDate,
          nextDate: baseDate,
          targetCollapsed: true,
          nonce: Date.now() + Math.random()
        });
        return;
      }

      const nextDate = applyBirthdayAction(baseDate, action, styleConfig.minYear, styleConfig.maxYear);
      setManualDate(nextDate);
      setManualTrigger({
        action,
        startedAt: performance.now(),
        duration: Math.max(0.32, defaultStepDuration),
        prevDate: baseDate,
        nextDate,
        nonce: Date.now() + Math.random()
      });
    },
    [
      sfxConfig,
      isRecording,
      isPlaying,
      parseResult.events,
      initialDate,
      styleConfig,
      manualDate,
      defaultStepDuration
    ]
  );

  const handleExpandPreview = useCallback(() => {
    const timelineNow = computeBirthdayStateAtTime(
      parseResult.events,
      initialDate,
      currentTimeRef.current,
      styleConfig
    );
    const baseDate = manualDate ?? timelineNow.date;
    setManualDate(baseDate);
    setManualCollapsed(false);
    setManualTrigger({
      action: 'OK',
      startedAt: performance.now(),
      duration: styleConfig.collapseDuration + 0.1,
      prevDate: baseDate,
      nextDate: baseDate,
      targetCollapsed: false,
      nonce: Date.now() + Math.random()
    });
  }, [parseResult.events, initialDate, styleConfig, manualDate]);

  const clearCountdownTimers = useCallback(() => {
    for (const tid of countdownTimersRef.current) {
      window.clearTimeout(tid);
    }
    countdownTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearCountdownTimers();
  }, [clearCountdownTimers]);

  const handleToggleRecording = () => {
    if (isRecording) {
      setIsRecording(false);
      clearIdleOverrides();
      return;
    }
    if (recordCountdown !== null) {
      clearCountdownTimers();
      setRecordCountdown(null);
      return;
    }

    setIsPlaying(false);
    setManualDate(initialDate);
    setManualCollapsed(false);
    clearCountdownTimers();
    setRecordCountdown(3);

    const t2 = window.setTimeout(() => setRecordCountdown(2), 1000);
    const t1 = window.setTimeout(() => setRecordCountdown(1), 2000);
    const t0 = window.setTimeout(() => {
      countdownTimersRef.current = [];
      setRecordCountdown(null);
      recordStartPerfRef.current = performance.now();
      recordCursorSecRef.current = 0;
      recordedTokensRef.current = [];
      setRecordingElapsedSec(0);
      setSequenceText('');
      setIsRecording(true);
    }, 3000);

    countdownTimersRef.current = [t2, t1, t0];
  };

  const handleTogglePlay = () => {
    if (recordCountdown !== null) {
      clearCountdownTimers();
      setRecordCountdown(null);
    }
    if (isRecording) setIsRecording(false);
    clearIdleOverrides();
    if (!isPlaying && currentTime >= parseResult.totalDuration - 0.01) {
      setCurrentTime(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleStop = () => {
    setIsPlaying(false);
    clearIdleOverrides();
    setCurrentTime(0);
  };

  const handleSeek = (t: number) => {
    setIsPlaying(false);
    clearIdleOverrides();
    setCurrentTime(t);
  };

  const handleAppendToken = useCallback(
    (token: string) => {
      clearIdleOverrides();
      setSequenceText((prev) => {
        const trimmed = prev.replace(/[\s;,]+$/g, '');
        if (!trimmed) return token;
        return `${trimmed};${token}`;
      });
    },
    [clearIdleOverrides]
  );

  const computeAutoDate = useCallback(
    (
      goal: DateValue,
      displayMode: BirthdayStyleConfig['displayMode'],
      dateFormat: BirthdayStyleConfig['dateFormat'],
      avoidCurrent = false
    ): DateValue => {
      for (let i = 0; i < 6; i++) {
        const candidate = deriveAutoInitialDate({
          targetDate: goal,
          displayMode,
          dateFormat,
          minYear: styleConfig.minYear,
          maxYear: styleConfig.maxYear
        });
        if (
          !avoidCurrent ||
          candidate.year !== initialDate.year ||
          candidate.month !== initialDate.month ||
          candidate.day !== initialDate.day
        ) {
          return candidate;
        }
      }
      return deriveAutoInitialDate({
        targetDate: goal,
        displayMode,
        dateFormat,
        minYear: styleConfig.minYear,
        maxYear: styleConfig.maxYear
      });
    },
    [styleConfig.minYear, styleConfig.maxYear, initialDate]
  );

  const handleGenerateSequence = (includeOk: boolean) => {
    setIsPlaying(false);
    clearIdleOverrides();
    const generated = generateBirthdaySequence({
      initialDate,
      targetDate,
      displayMode: styleConfig.displayMode,
      dateFormat: styleConfig.dateFormat,
      stepDuration: defaultStepDuration,
      fieldPauseSec: 0.25,
      includeOk,
      okDuration: Math.max(0.65, styleConfig.collapseDuration + 0.25),
      minYear: styleConfig.minYear,
      maxYear: styleConfig.maxYear
    });
    setSequenceText(generated);
    setCurrentTime(0);
  };

  const handleStartExport = async () => {
    if (isExporting) return;
    setIsPlaying(false);
    setIsRecording(false);
    clearIdleOverrides();
    setExportError(null);
    setLastExportResult(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);

    try {
      const safeDuration = Math.max(0.5, parseResult.totalDuration);
      const hasAudio =
        sfxConfig.enabled &&
        sfxConfig.volume > 0.001 &&
        parseResult.events.some((e) => e.type === 'action');
      const wavBytes = hasAudio
        ? renderBirthdayTimelineWav(parseResult.events, safeDuration, sfxConfig)
        : null;

      const result = await runCustomVideoExport({
        renderFrameAtTime: (ctx, timeSec, frameBackdrop, duration) => {
          renderBirthdayFrame(ctx, styleConfig, initialDate, parseResult.events, timeSec, {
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
    const next: BirthdayPreset = {
      id: `bday-user-${Date.now()}`,
      name,
      style: { ...styleConfig },
      sfx: { ...sfxConfig },
      initialDate: { ...initialDate }
    };
    const updated = [next, ...userPresets];
    setUserPresets(updated);
    saveBirthdayUserPresets(updated);
  };

  const handleDeletePreset = (id: string) => {
    const updated = userPresets.filter((p) => p.id !== id);
    setUserPresets(updated);
    saveBirthdayUserPresets(updated);
  };

  const handleApplyPreset = (preset: BirthdayPreset) => {
    clearIdleOverrides();
    setStyleConfig({ ...DEFAULT_BIRTHDAY_STYLE_CONFIG, ...preset.style });
    if (preset.sfx) {
      setSfxConfig({ ...DEFAULT_SFX_CONFIG, ...preset.sfx });
    }
    if (preset.initialDate) {
      setInitialDate(preset.initialDate);
    }
    if (preset.sequenceText) {
      setSequenceText(preset.sequenceText);
    }
  };

  const timelineEvalNow = computeBirthdayStateAtTime(
    parseResult.events,
    initialDate,
    currentTime,
    styleConfig
  );
  const isPreviewCollapsed = manualCollapsed ?? timelineEvalNow.isCollapsed;

  return (
    <main className="studio-workspace">
      <BirthdayPreviewStage
        styleConfig={styleConfig}
        initialDate={initialDate}
        events={parseResult.events}
        totalDuration={parseResult.totalDuration}
        currentTime={currentTime}
        isPlaying={isPlaying}
        backdrop={backdrop}
        isRecording={isRecording}
        recordCountdown={recordCountdown}
        manualTrigger={manualTrigger}
        overrideDate={manualDate}
        overrideCollapsed={manualCollapsed}
        onBackdropChange={setBackdrop}
        onActionTrigger={handleActionTrigger}
        onExpandPreview={handleExpandPreview}
        onPickerYRatioChange={(pickerYRatio) => setStyleConfig((s) => ({ ...s, pickerYRatio }))}
        onOkYRatioChange={(okYRatio) => setStyleConfig((s) => ({ ...s, okYRatio }))}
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
            <Calendar size={15} />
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
            <BirthdaySequenceEditor
              displayMode={styleConfig.displayMode}
              dateFormat={styleConfig.dateFormat}
              minYear={styleConfig.minYear}
              maxYear={styleConfig.maxYear}
              initialDate={initialDate}
              targetDate={targetDate}
              autoInitialDate={autoInitialDate}
              sequenceText={sequenceText}
              middleEvents={middleParseResult.events}
              parseResult={parseResult}
              leadPauseSec={leadPauseSec}
              tailPauseSec={tailPauseSec}
              defaultStepDuration={defaultStepDuration}
              isRecording={isRecording}
              recordCountdown={recordCountdown}
              recordingElapsedSec={recordingElapsedSec}
              onDisplayModeChange={(displayMode) => {
                clearIdleOverrides();
                setStyleConfig((s) => ({ ...s, displayMode }));
                if (autoInitialDate) {
                  setInitialDate(
                    computeAutoDate(targetDate, displayMode, styleConfig.dateFormat, false)
                  );
                }
              }}
              onInitialDateChange={(next) => {
                clearIdleOverrides();
                setInitialDate(next);
              }}
              onTargetDateChange={(next) => {
                setTargetDate(next);
                if (autoInitialDate) {
                  clearIdleOverrides();
                  setInitialDate(
                    computeAutoDate(next, styleConfig.displayMode, styleConfig.dateFormat, false)
                  );
                }
              }}
              onAutoInitialDateChange={(enabled) => {
                setAutoInitialDate(enabled);
                if (enabled) {
                  clearIdleOverrides();
                  setInitialDate(
                    computeAutoDate(targetDate, styleConfig.displayMode, styleConfig.dateFormat, false)
                  );
                }
              }}
              onRerollAutoInitialDate={() => {
                clearIdleOverrides();
                setInitialDate(
                  computeAutoDate(targetDate, styleConfig.displayMode, styleConfig.dateFormat, true)
                );
              }}
              onGenerateSequence={handleGenerateSequence}
              onSequenceChange={(next) => {
                clearIdleOverrides();
                setSequenceText(next);
              }}
              onLeadPauseChange={setLeadPauseSec}
              onTailPauseChange={setTailPauseSec}
              onDefaultStepDurationChange={setDefaultStepDuration}
              onToggleRecording={handleToggleRecording}
              onAppendToken={handleAppendToken}
            />
          ) : (
            <BirthdayControlPanel
              activeTab={activeTab}
              styleConfig={styleConfig}
              sfxConfig={sfxConfig}
              totalDuration={parseResult.totalDuration}
              isPreviewCollapsed={isPreviewCollapsed}
              exportFormat={exportFormat}
              exportFilename={exportFilename}
              isExporting={isExporting}
              exportProgress={exportProgress}
              lastExportResult={lastExportResult}
              exportError={exportError}
              recentExports={recentExports}
              serverOnline={serverOnline}
              presets={allPresets}
              onStyleChange={(patch) => {
                const nextMode = patch.displayMode ?? styleConfig.displayMode;
                const nextFmt = patch.dateFormat ?? styleConfig.dateFormat;
                setStyleConfig((s) => ({ ...s, ...patch }));
                if (
                  autoInitialDate &&
                  (patch.displayMode !== undefined || patch.dateFormat !== undefined)
                ) {
                  clearIdleOverrides();
                  setInitialDate(computeAutoDate(targetDate, nextMode, nextFmt, false));
                }
              }}
              onResetStyle={() => {
                clearIdleOverrides();
                setStyleConfig({ ...DEFAULT_BIRTHDAY_STYLE_CONFIG });
              }}
              onToggleCollapsePreview={() => {
                if (isPreviewCollapsed) {
                  handleExpandPreview();
                } else {
                  handleActionTrigger('OK');
                }
              }}
              onSfxChange={(patch) => setSfxConfig((s) => ({ ...s, ...patch }))}
              onAuditionSfx={(presetId: SfxPresetId) => {
                liveSfxPlayer.playBirthdayAction(presetId, sfxConfig.volume, 'M+');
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
