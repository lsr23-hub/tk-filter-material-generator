import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Film, Keyboard, Palette, Volume2 } from 'lucide-react';
import { ControlPanel, type ExportFileEntry, type StudioTab } from './components/ControlPanel.tsx';
import { PreviewStage } from './components/PreviewStage.tsx';
import { SequenceEditor } from './components/SequenceEditor.tsx';
import { TimelineBar } from './components/TimelineBar.tsx';
import { liveSfxPlayer } from './core/audioSynth.ts';
import { runVideoExport, type ExportProgress, type ExportResult } from './core/exporter.ts';
import {
  BUILT_IN_PRESETS,
  DEFAULT_SFX_CONFIG,
  loadLastStudioState,
  loadUserPresets,
  saveLastStudioState,
  saveUserPresets
} from './core/presets.ts';
import { computeInputTextAtTime, DEFAULT_STYLE_CONFIG } from './core/renderer.ts';
import {
  compileDsl,
  composeFullTimeline,
  EXAMPLE_SEQUENCE,
  formatKeyTokenName,
  formatSeconds
} from './core/sequenceDsl.ts';
import type {
  ExportFormat,
  KeyId,
  KeyboardStyleConfig,
  ManualTriggerEvent,
  PreviewBackdrop,
  SfxConfig,
  SfxPresetId,
  UserPreset
} from './core/types.ts';

function resolvePhysicalKey(ev: KeyboardEvent): KeyId | null {
  if (ev.ctrlKey || ev.altKey || ev.metaKey) return null;
  if (ev.key === 'Backspace') return 'BACK';
  if (ev.key === 'Enter') return 'OK';
  if (/^[a-zA-Z]$/.test(ev.key)) return ev.key.toUpperCase() as KeyId;
  return null;
}

export const App: React.FC = () => {
  const initialSaved = useMemo(() => loadLastStudioState(), []);

  const [activeTab, setActiveTab] = useState<StudioTab>('sequence');
  const [sequenceText, setSequenceText] = useState<string>(
    initialSaved?.sequenceText ?? EXAMPLE_SEQUENCE
  );
  const [leadPauseSec, setLeadPauseSec] = useState<number>(
    initialSaved?.leadPauseSec ?? 0.5
  );
  const [tailPauseSec, setTailPauseSec] = useState<number>(
    initialSaved?.tailPauseSec ?? 0.5
  );
  const [defaultKeyDuration, setDefaultKeyDuration] = useState<number>(
    initialSaved?.defaultKeyDuration ?? 0.45
  );
  const [styleConfig, setStyleConfig] = useState<KeyboardStyleConfig>(() => ({
    ...DEFAULT_STYLE_CONFIG,
    ...(initialSaved?.style ?? {})
  }));
  const [sfxConfig, setSfxConfig] = useState<SfxConfig>(() => ({
    ...DEFAULT_SFX_CONFIG,
    ...(initialSaved?.sfx ?? {})
  }));

  const [backdrop, setBackdrop] = useState<PreviewBackdrop>('checker');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loop, setLoop] = useState<boolean>(false);
  const [manualTrigger, setManualTrigger] = useState<ManualTriggerEvent | null>(null);
  const [manualInputText, setManualInputText] = useState<string | null>(null);

  // Live timing recording + 3-2-1 countdown + single-key pick state
  const [recordCountdown, setRecordCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isPickingKey, setIsPickingKey] = useState<boolean>(false);
  const [recordingElapsedSec, setRecordingElapsedSec] = useState<number>(0);
  const countdownTimersRef = useRef<number[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const recordCursorSecRef = useRef<number>(0);
  const recordedTokensRef = useRef<string[]>([]);

  // Presets
  const [userPresets, setUserPresets] = useState<UserPreset[]>(() => loadUserPresets());
  const allPresets = useMemo(() => [...BUILT_IN_PRESETS, ...userPresets], [userPresets]);

  // Server & export state
  const [serverOnline, setServerOnline] = useState<boolean>(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mov-alpha');
  const [exportFilename, setExportFilename] = useState<string>('抖音悬浮键盘素材');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [lastExportResult, setLastExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [recentExports, setRecentExports] = useState<ExportFileEntry[]>([]);
  const exportAbortRef = useRef<AbortController | null>(null);

  const middleParseResult = useMemo(
    () => compileDsl(sequenceText, defaultKeyDuration),
    [sequenceText, defaultKeyDuration]
  );

  const parseResult = useMemo(
    () => composeFullTimeline(middleParseResult, leadPauseSec, tailPauseSec),
    [middleParseResult, leadPauseSec, tailPauseSec]
  );

  // Refs for stable playback loop without restarting on SFX/loop tweaks
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const sfxConfigRef = useRef(sfxConfig);
  sfxConfigRef.current = sfxConfig;
  const loopRef = useRef(loop);
  loopRef.current = loop;

  // Persist last state
  useEffect(() => {
    saveLastStudioState({
      sequenceText,
      leadPauseSec,
      tailPauseSec,
      defaultKeyDuration,
      style: styleConfig,
      sfx: sfxConfig
    });
  }, [sequenceText, leadPauseSec, tailPauseSec, defaultKeyDuration, styleConfig, sfxConfig]);

  // Clamp currentTime if timeline shrinks
  useEffect(() => {
    if (currentTime > parseResult.totalDuration && !isPlaying) {
      setCurrentTime(Math.max(0, parseResult.totalDuration));
    }
  }, [parseResult.totalDuration, currentTime, isPlaying]);

  const refreshServerStatus = useCallback(async () => {
    try {
      const [hRes, eRes] = await Promise.all([fetch('/api/health'), fetch('/api/exports')]);
      if (hRes.ok) {
        const h = (await hRes.json()) as { ok: boolean };
        setServerOnline(Boolean(h.ok));
      } else {
        setServerOnline(false);
      }
      if (eRes.ok) {
        const e = (await eRes.json()) as { files: ExportFileEntry[] };
        setRecentExports(e.files ?? []);
      }
    } catch {
      setServerOnline(false);
    }
  }, []);

  useEffect(() => {
    void refreshServerStatus();
    const timer = window.setInterval(() => {
      void refreshServerStatus();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [refreshServerStatus]);

  // Recording clock ticker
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

  // Playback loop with sample-accurate SFX onset triggering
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
      if (ev.type === 'key' && ev.startTime < startAt - 0.01) {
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
            ev.type === 'key' &&
            !playedEventIdsRef.current.has(ev.id) &&
            nextTime >= ev.startTime
          ) {
            playedEventIdsRef.current.add(ev.id);
            liveSfxPlayer.playKey(activeSfx.presetId, activeSfx.volume, ev.keyId);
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

  const triggerVisualEffect = useCallback(
    (keyId: KeyId, durationSec?: number) => {
      setManualTrigger({
        keyId,
        startedAt: performance.now(),
        duration: durationSec ?? Math.max(0.38, defaultKeyDuration),
        nonce: Date.now() + Math.random()
      });
    },
    [defaultKeyDuration]
  );

  const appendSequenceToken = useCallback((token: string) => {
    setManualInputText(null);
    setSequenceText((prev) => {
      const trimmed = prev.replace(/[\s;,]+$/g, '');
      if (!trimmed) return token;
      return `${trimmed};${token}`;
    });
  }, []);

  const handleKeyTrigger = useCallback(
    (keyId: KeyId) => {
      triggerVisualEffect(keyId);
      if (sfxConfig.enabled) {
        liveSfxPlayer.playKey(sfxConfig.presetId, sfxConfig.volume, keyId);
      }

      if (isPickingKey) {
        if (keyId !== 'BACK' && keyId !== 'OK') {
          appendSequenceToken(`${keyId}${formatSeconds(defaultKeyDuration)}`);
          setIsPickingKey(false);
        }
        return;
      }

      if (!isRecording) {
        if (!isPlaying) {
          setManualInputText((prev) => {
            const base = prev ?? computeInputTextAtTime(parseResult.events, currentTimeRef.current);
            if (keyId === 'BACK') return base.slice(0, -1);
            if (keyId === 'OK') return '';
            return base + keyId;
          });
        }
        return;
      }

      const tokenName = formatKeyTokenName(keyId);
      const dur = defaultKeyDuration;
      const nowSec = (performance.now() - recordStartPerfRef.current) / 1000;
      const gap = nowSec - recordCursorSecRef.current;

      if (gap >= 0.06) {
        recordedTokensRef.current.push(`pause${formatSeconds(gap)}`);
        recordCursorSecRef.current += Math.round(gap * 1000) / 1000;
      }
      recordedTokensRef.current.push(`${tokenName}${formatSeconds(dur)}`);
      recordCursorSecRef.current += dur;
      setSequenceText(recordedTokensRef.current.join(';'));
    },
    [
      triggerVisualEffect,
      sfxConfig,
      defaultKeyDuration,
      isPickingKey,
      appendSequenceToken,
      isRecording,
      isPlaying,
      parseResult.events
    ]
  );

  // Physical keyboard capture for single-key pick ("加按键")
  useEffect(() => {
    if (!isPickingKey) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setIsPickingKey(false);
        return;
      }
      if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.repeat) return;
      if (/^[a-zA-Z]$/.test(ev.key)) {
        ev.preventDefault();
        handleKeyTrigger(ev.key.toUpperCase() as KeyId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPickingKey, handleKeyTrigger]);

  // Physical keyboard capture during live recording
  useEffect(() => {
    if (!isRecording) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (ev.repeat) return;
      const keyId = resolvePhysicalKey(ev);
      if (!keyId) return;
      ev.preventDefault();
      handleKeyTrigger(keyId);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRecording, handleKeyTrigger]);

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
      return;
    }
    if (recordCountdown !== null) {
      clearCountdownTimers();
      setRecordCountdown(null);
      return;
    }

    setIsPlaying(false);
    setIsPickingKey(false);
    setManualInputText(null);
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
    setIsPickingKey(false);
    setManualInputText(null);
    if (!isPlaying && currentTime >= parseResult.totalDuration - 0.01) {
      setCurrentTime(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleStop = () => {
    setIsPlaying(false);
    setIsPickingKey(false);
    setManualInputText(null);
    setCurrentTime(0);
  };

  const handleSeek = (t: number) => {
    setIsPlaying(false);
    setIsPickingKey(false);
    setManualInputText(null);
    setCurrentTime(t);
  };

  const handleStyleChange = (patch: Partial<KeyboardStyleConfig>, previewEffect = false) => {
    setStyleConfig((s) => ({ ...s, ...patch }));
    if (previewEffect && !isPlaying) {
      triggerVisualEffect('B', 0.55);
    }
  };

  const handlePreviewEffect = () => {
    triggerVisualEffect('B', 0.55);
    if (sfxConfig.enabled) {
      liveSfxPlayer.playKey(sfxConfig.presetId, sfxConfig.volume, 'B');
    }
  };

  const handleStartExport = async () => {
    if (isExporting) return;
    setIsPlaying(false);
    setIsRecording(false);
    setExportError(null);
    setLastExportResult(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);

    try {
      const result = await runVideoExport({
        style: styleConfig,
        events: parseResult.events,
        totalDuration: Math.max(0.5, parseResult.totalDuration),
        sfx: sfxConfig,
        format: exportFormat,
        filename: exportFilename,
        signal: controller.signal,
        onProgress: setExportProgress
      });
      setLastExportResult(result);
      await refreshServerStatus();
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
    const next: UserPreset = {
      id: `user-${Date.now()}`,
      name,
      style: { ...styleConfig },
      sfx: { ...sfxConfig }
    };
    const updated = [next, ...userPresets];
    setUserPresets(updated);
    saveUserPresets(updated);
  };

  const handleDeletePreset = (id: string) => {
    const updated = userPresets.filter((p) => p.id !== id);
    setUserPresets(updated);
    saveUserPresets(updated);
  };

  const handleApplyPreset = (preset: UserPreset) => {
    setStyleConfig({ ...DEFAULT_STYLE_CONFIG, ...preset.style });
    if (preset.sfx) {
      setSfxConfig({ ...DEFAULT_SFX_CONFIG, ...preset.sfx });
    }
    if (preset.sequenceText) {
      setSequenceText(preset.sequenceText);
    }
    if (!isPlaying) {
      triggerVisualEffect('B', 0.55);
    }
  };

  const previewOverrideInputText = isRecording
    ? computeInputTextAtTime(parseResult.events, Number.POSITIVE_INFINITY)
    : manualInputText;

  return (
    <div className="studio-shell">
      <header className="studio-header">
        <div className="brand-group">
          <div className="brand-badge">K</div>
          <div className="brand-title">悬浮键盘生成器</div>
        </div>

        <div className="header-status-group">
          <div className="pill-badge">
            <span className={`pill-dot ${serverOnline ? '' : 'offline'}`} />
            <span>{serverOnline ? '就绪' : '未连接'}</span>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setActiveTab('export')}
          >
            <Film size={14} /> 导出素材
          </button>
        </div>
      </header>

      <main className="studio-workspace">
        <PreviewStage
          styleConfig={styleConfig}
          events={parseResult.events}
          totalDuration={parseResult.totalDuration}
          currentTime={currentTime}
          isPlaying={isPlaying}
          backdrop={backdrop}
          isRecording={isRecording}
          recordCountdown={recordCountdown}
          manualTrigger={manualTrigger}
          overrideInputText={previewOverrideInputText}
          onBackdropChange={setBackdrop}
          onKeyTrigger={handleKeyTrigger}
          onYRatioChange={(yRatio) => setStyleConfig((s) => ({ ...s, yRatio }))}
          timelineSlot={
            <TimelineBar
              events={parseResult.events}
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
              onClick={() => setActiveTab('sequence')}
            >
              <Keyboard size={15} />
              <span>① 编排</span>
            </button>
            <button
              type="button"
              className={`step-tab ${activeTab === 'style' ? 'active' : ''}`}
              onClick={() => setActiveTab('style')}
            >
              <Palette size={15} />
              <span>② 样式</span>
            </button>
            <button
              type="button"
              className={`step-tab ${activeTab === 'audio' ? 'active' : ''}`}
              onClick={() => setActiveTab('audio')}
            >
              <Volume2 size={15} />
              <span>③ 音效</span>
            </button>
            <button
              type="button"
              className={`step-tab ${activeTab === 'export' ? 'active' : ''}`}
              onClick={() => setActiveTab('export')}
            >
              <Film size={15} />
              <span>④ 导出</span>
            </button>
          </nav>

          <div className="editor-scroll">
            {activeTab === 'sequence' ? (
              <SequenceEditor
                sequenceText={sequenceText}
                middleEvents={middleParseResult.events}
                parseResult={parseResult}
                leadPauseSec={leadPauseSec}
                tailPauseSec={tailPauseSec}
                defaultKeyDuration={defaultKeyDuration}
                isRecording={isRecording}
                isPickingKey={isPickingKey}
                recordCountdown={recordCountdown}
                recordingElapsedSec={recordingElapsedSec}
                onSequenceChange={(next) => {
                  setManualInputText(null);
                  setSequenceText(next);
                }}
                onLeadPauseChange={setLeadPauseSec}
                onTailPauseChange={setTailPauseSec}
                onDefaultKeyDurationChange={setDefaultKeyDuration}
                onToggleRecording={handleToggleRecording}
                onTogglePickKey={() => {
                  if (document.activeElement instanceof HTMLElement) {
                    document.activeElement.blur();
                  }
                  setIsPickingKey((p) => !p);
                }}
                onAppendToken={appendSequenceToken}
              />
            ) : (
              <ControlPanel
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
                onStyleChange={handleStyleChange}
                onResetStyle={() => {
                  setStyleConfig({ ...DEFAULT_STYLE_CONFIG });
                  if (!isPlaying) triggerVisualEffect('B', 0.55);
                }}
                onPreviewEffect={handlePreviewEffect}
                onSfxChange={(patch) => setSfxConfig((s) => ({ ...s, ...patch }))}
                onAuditionSfx={(presetId: SfxPresetId) => {
                  liveSfxPlayer.playKey(presetId, sfxConfig.volume, 'B');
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
    </div>
  );
};

export default App;
