import { SFX_SAMPLE_RATE } from '../audioSynth.ts';
import { getTickPercent } from './progressDsl.ts';
import { computeProgressStateAtTime } from './progressRenderer.ts';
import type {
  ProgressSfxConfig,
  ProgressSfxPresetId,
  ProgressStyleConfig,
  ProgressTickItem,
  ProgressTimelineEvent
} from './progressTypes.ts';

export interface ProgressSfxPresetMeta {
  id: ProgressSfxPresetId;
  name: string;
  description: string;
}

export const PROGRESS_SFX_PRESET_LIST: ProgressSfxPresetMeta[] = [
  {
    id: 'tick-climb',
    name: '刻度递增',
    description: '经过每个刻度时发出逐级升调的提示音，到达终点清脆定格'
  },
  {
    id: 'rise-sweep',
    name: '上升滑音',
    description: '柔和科技感升调提示 + 终点清亮提示音'
  },
  {
    id: 'mech-meter',
    name: '机械刻度',
    description: '仪表盘/转盘咔哒刻度感 + 终点锁定提示'
  }
];

export interface ProgressAudioCue {
  id: string;
  kind: 'tick' | 'arrival';
  timeSec: number;
  ratio01: number;
}

/**
 * Extracts deterministic tick-crossing and final-arrival audio cue timestamps
 * from the timeline so Web Audio live playback and offline WAV export match 1:1.
 */
export function extractProgressAudioCues(
  events: ProgressTimelineEvent[],
  ticks: ProgressTickItem[],
  style: ProgressStyleConfig
): ProgressAudioCue[] {
  const moveEvents = events.filter((e) => e.type === 'move');
  if (moveEvents.length === 0) return [];

  const tickThresholds = ticks
    .map((_t, idx) => ({ idx, pct: getTickPercent(idx, ticks.length) }))
    .sort((a, b) => a.pct - b.pct);

  const cues: ProgressAudioCue[] = [];
  const stepSec = 1 / 60;
  const firstStart = moveEvents[0].startTime;
  const lastEnd = moveEvents[moveEvents.length - 1].endTime;

  let prevPct = computeProgressStateAtTime(events, ticks, firstStart, style).currentPercent;
  let cueCounter = 0;

  for (let t = firstStart + stepSec; t <= lastEnd + 1e-6; t += stepSec) {
    const curPct = computeProgressStateAtTime(events, ticks, t, style).currentPercent;
    for (const th of tickThresholds) {
      const crossedUp = prevPct < th.pct && curPct >= th.pct;
      const crossedDown = prevPct > th.pct && curPct <= th.pct;
      if (crossedUp || crossedDown) {
        const lastCue = cues[cues.length - 1];
        if (!lastCue || t - lastCue.timeSec >= 0.07) {
          cues.push({
            id: `cue-tick-${cueCounter++}`,
            kind: 'tick',
            timeSec: Math.round(t * 1000) / 1000,
            ratio01: Math.max(0, Math.min(1, th.pct / 100))
          });
        }
      }
    }
    prevPct = curPct;
  }

  cues.push({
    id: 'cue-arrival',
    kind: 'arrival',
    timeSec: Math.round(lastEnd * 1000) / 1000,
    ratio01: 1
  });

  return cues;
}

export function synthesizeProgressCueSamples(
  presetId: ProgressSfxPresetId,
  kind: 'tick' | 'arrival',
  ratio01: number,
  sampleRate = SFX_SAMPLE_RATE
): Float32Array {
  const isArrival = kind === 'arrival';
  const durationSec = isArrival ? 0.24 : 0.075;
  const length = Math.floor(sampleRate * durationSec);
  const out = new Float32Array(length);

  let seed = 4099;
  const nextNoise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  if (isArrival) {
    const f1 = presetId === 'mech-meter' ? 880 : presetId === 'rise-sweep' ? 1174.66 : 1046.5;
    const f2 = f1 * 1.5;
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const u = i / length;
      p1 += (2 * Math.PI * f1) / sampleRate;
      p2 += (2 * Math.PI * f2) / sampleRate;
      const env = Math.exp(-t * 16) * Math.min(1, t / 0.003);
      const tone = Math.sin(p1) * 0.65 + Math.sin(p2) * 0.35;
      const tailFade = u > 0.8 ? (1 - u) / 0.2 : 1;
      out[i] = Math.tanh(tone * env * 1.15) * 0.72 * tailFade;
    }
    return out;
  }

  if (presetId === 'mech-meter') {
    const baseFreq = 420 + ratio01 * 280;
    let phase = 0;
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const u = i / length;
      phase += (2 * Math.PI * baseFreq) / sampleRate;
      lp = lp * 0.4 + nextNoise() * 0.6;
      const click = lp * Math.exp(-t * 340) * 0.62;
      const body = Math.sin(phase) * Math.exp(-t * 85) * 0.48;
      const tailFade = u > 0.8 ? (1 - u) / 0.2 : 1;
      out[i] = Math.tanh((click + body) * 1.2) * 0.72 * tailFade;
    }
    return out;
  }

  if (presetId === 'rise-sweep') {
    const startF = 520 + ratio01 * 480;
    const endF = startF * 1.32;
    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const u = i / length;
      const f = startF + (endF - startF) * u;
      phase += (2 * Math.PI * f) / sampleRate;
      const env = Math.exp(-t * 42) * Math.min(1, t / 0.003);
      const tailFade = u > 0.8 ? (1 - u) / 0.2 : 1;
      out[i] = Math.tanh(Math.sin(phase) * env * 1.1) * 0.66 * tailFade;
    }
    return out;
  }

  // tick-climb (default)
  const fStart = 660 + ratio01 * 560;
  const fEnd = fStart * 1.22;
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const u = i / length;
    const freq = fStart + (fEnd - fStart) * (1 - Math.exp(-t * 60));
    phase += (2 * Math.PI * freq) / sampleRate;
    const env = Math.exp(-t * 50) * Math.min(1, t / 0.0025);
    const tailFade = u > 0.8 ? (1 - u) / 0.2 : 1;
    out[i] = Math.tanh(Math.sin(phase) * env * 1.15) * 0.7 * tailFade;
  }
  return out;
}

export function renderProgressTimelineWav(
  events: ProgressTimelineEvent[],
  ticks: ProgressTickItem[],
  style: ProgressStyleConfig,
  totalDurationSec: number,
  sfx: ProgressSfxConfig
): Uint8Array {
  const sampleRate = SFX_SAMPLE_RATE;
  const numChannels = 2;
  const totalSamples = Math.max(1, Math.ceil(totalDurationSec * sampleRate));
  const mix = new Float32Array(totalSamples);

  if (sfx.enabled && sfx.volume > 0.001) {
    const cues = extractProgressAudioCues(events, ticks, style);
    for (const cue of cues) {
      const startSample = Math.round(cue.timeSec * sampleRate);
      if (startSample < 0 || startSample >= totalSamples) continue;
      const samples = synthesizeProgressCueSamples(
        sfx.presetId,
        cue.kind,
        cue.ratio01,
        sampleRate
      );
      for (let i = 0; i < samples.length; i++) {
        const idx = startSample + i;
        if (idx >= totalSamples) break;
        mix[idx] += samples[i] * sfx.volume;
      }
    }
  }

  const dataBytes = totalSamples * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const sample = Math.max(-0.98, Math.min(0.98, mix[i]));
    const int16 = sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767);
    view.setInt16(offset, int16, true);
    view.setInt16(offset + 2, int16, true);
    offset += 4;
  }

  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

class ProgressSfxPlayer {
  private ctx: AudioContext | null = null;
  private cache = new Map<string, AudioBuffer>();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ sampleRate: SFX_SAMPLE_RATE });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  playCue(
    presetId: ProgressSfxPresetId,
    volume: number,
    kind: 'tick' | 'arrival',
    ratio01: number
  ): void {
    if (volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const bucket = kind === 'arrival' ? 'arr' : String(Math.round(ratio01 * 10));
    const cacheKey = `${presetId}:${kind}:${bucket}`;
    let audioBuffer = this.cache.get(cacheKey);
    if (!audioBuffer) {
      const samples = synthesizeProgressCueSamples(presetId, kind, ratio01, ctx.sampleRate);
      audioBuffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      audioBuffer.getChannelData(0).set(samples);
      this.cache.set(cacheKey, audioBuffer);
    }

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  }

  audition(presetId: ProgressSfxPresetId, volume: number): void {
    this.playCue(presetId, volume, 'tick', 0.55);
    window.setTimeout(() => {
      this.playCue(presetId, volume, 'arrival', 1);
    }, 160);
  }
}

export const progressSfxPlayer = new ProgressSfxPlayer();
