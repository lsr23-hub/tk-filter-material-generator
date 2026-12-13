import type { KeyId, SfxConfig, SfxPresetId, TimelineEvent } from './types.ts';

export const SFX_SAMPLE_RATE = 48000;

export interface SfxPresetMeta {
  id: SfxPresetId;
  name: string;
  description: string;
}

export const SFX_PRESET_LIST: SfxPresetMeta[] = [
  {
    id: 'bubble',
    name: '气泡音',
    description: '短促通透的高频水滴/气泡轻敲感，最有刷屏互动滤镜味'
  },
  {
    id: 'mechanical',
    name: '机械音',
    description: '带一点段落感与木质共鸣的机械键盘轻敲声'
  },
  {
    id: 'soft-tap',
    name: '触屏音',
    description: '温润不刺耳的 iOS/移动端虚拟键盘轻触反馈'
  }
];

function getKeyVariant(keyId: KeyId | undefined): 'ok' | 'back' | 'letter' {
  if (keyId === 'OK') return 'ok';
  if (keyId === 'BACK') return 'back';
  return 'letter';
}

/**
 * Maps a birthday action token ('M+' | 'M-' | 'D+' | 'D-' | 'Y+' | 'Y-' | 'OK')
 * to a deterministic KeyId for procedural DSP click synthesis.
 */
export function mapBirthdayActionToKeyId(action?: string): KeyId {
  switch (action) {
    case 'OK':
      return 'OK';
    case 'M+':
      return 'C';
    case 'D+':
      return 'E';
    case 'Y+':
      return 'G';
    case 'M-':
    case 'D-':
    case 'Y-':
      return 'BACK';
    default:
      return 'B';
  }
}

/**
 * Deterministic procedural DSP generator producing a mono float32 click sample buffer at 48kHz.
 * Used by BOTH Web Audio preview and offline WAV export so preview matches export 1:1.
 */
export function synthesizeKeySfxSamples(
  presetId: SfxPresetId,
  keyId?: KeyId,
  sampleRate = SFX_SAMPLE_RATE
): Float32Array {
  const variant = getKeyVariant(keyId);
  const durationSec = presetId === 'bubble' ? 0.085 : presetId === 'mechanical' ? 0.075 : 0.065;
  const length = Math.floor(sampleRate * durationSec);
  const out = new Float32Array(length);

  //Deterministic tiny pitch offset per letter so rapid typing sounds organic
  let letterSemitone = 0;
  if (variant === 'letter' && keyId) {
    letterSemitone = ((keyId.charCodeAt(0) - 65) % 5) - 2;
  }
  const pitchFactor = Math.pow(2, letterSemitone / 12);

  // Simple deterministic LCG pseudo-noise for crisp transient click
  let seed = 1337;
  const nextNoise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  if (presetId === 'bubble') {
    const fStart = (variant === 'ok' ? 1280 : variant === 'back' ? 680 : 960) * pitchFactor;
    const fEnd = (variant === 'ok' ? 1960 : variant === 'back' ? 430 : 1420) * pitchFactor;
    let phase = 0;
    let phase2 = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const u = i / length;
      const freq = fStart + (fEnd - fStart) * (1 - Math.exp(-t * 65));
      phase += (2 * Math.PI * freq) / sampleRate;
      phase2 += (2 * Math.PI * (freq * 1.52)) / sampleRate;

      const bodyEnv = Math.exp(-t * 52) * Math.min(1, t / 0.0025);
      const clickEnv = Math.exp(-t * 420);
      const tone = Math.sin(phase) * 0.72 + Math.sin(phase2) * 0.22;
      const transient = nextNoise() * clickEnv * 0.25;
      const tailFade = u > 0.8 ? (1 - u) / 0.2 : 1;
      out[i] = Math.tanh((tone * bodyEnv + transient) * 1.15) * 0.78 * tailFade;
    }
    return out;
  }

  if (presetId === 'mechanical') {
    const baseFreq = (variant === 'ok' ? 540 : variant === 'back' ? 320 : 440) * pitchFactor;
    let phase = 0;
    let lp = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const u = i / length;
      phase += (2 * Math.PI * baseFreq * (1 + 0.6 * Math.exp(-t * 120))) / sampleRate;

      const rawNoise = nextNoise();
      lp = lp * 0.45 + rawNoise * 0.55;
      const snapEnv = Math.exp(-t * 320);
      const bottomEnv = Math.exp(-t * 78) * Math.min(1, t / 0.0015);
      const thock = Math.sin(phase) * bottomEnv * 0.58;
      const switchClick = lp * snapEnv * 0.65;
      const tailFade = u > 0.8 ? (1 - u) / 0.2 : 1;
      out[i] = Math.tanh((thock + switchClick) * 1.25) * 0.8 * tailFade;
    }
    return out;
  }

  // soft-tap
  const startF = (variant === 'ok' ? 760 : variant === 'back' ? 420 : 610) * pitchFactor;
  const endF = (variant === 'ok' ? 620 : variant === 'back' ? 280 : 470) * pitchFactor;
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const u = i / length;
    const freq = endF + (startF - endF) * Math.exp(-t * 90);
    phase += (2 * Math.PI * freq) / sampleRate;
    const env = Math.exp(-t * 70) * Math.min(1, t / 0.003);
    const tap = Math.sin(phase) * env * 0.78 + nextNoise() * Math.exp(-t * 500) * 0.14;
    const tailFade = u > 0.8 ? (1 - u) / 0.2 : 1;
    out[i] = Math.tanh(tap) * 0.72 * tailFade;
  }
  return out;
}

/**
 * Renders a generic stereo 16-bit 48kHz WAV Uint8Array from arbitrary timed SFX triggers.
 */
function renderActionTimelineWav(
  triggers: Array<{ startTime: number; keyId?: KeyId }>,
  totalDurationSec: number,
  sfx: SfxConfig
): Uint8Array {
  const sampleRate = SFX_SAMPLE_RATE;
  const numChannels = 2;
  const totalSamples = Math.max(1, Math.ceil(totalDurationSec * sampleRate));
  const mix = new Float32Array(totalSamples);

  if (sfx.enabled && sfx.volume > 0.001) {
    for (const trig of triggers) {
      const startSample = Math.round(trig.startTime * sampleRate);
      if (startSample < 0 || startSample >= totalSamples) continue;
      const click = synthesizeKeySfxSamples(sfx.presetId, trig.keyId, sampleRate);
      for (let i = 0; i < click.length; i++) {
        const idx = startSample + i;
        if (idx >= totalSamples) break;
        mix[idx] += click[i] * sfx.volume;
      }
    }
  }

  const dataBytes = totalSamples * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  // RIFF header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true); // byte rate
  view.setUint16(32, numChannels * 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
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

/**
 * Renders the full timeline audio track as a 48kHz 16-bit stereo WAV Uint8Array.
 * Used when exporting MOV/MP4 with audio.
 */
export function renderTimelineWav(
  events: TimelineEvent[],
  totalDurationSec: number,
  sfx: SfxConfig
): Uint8Array {
  const triggers = events
    .filter((ev) => ev.type === 'key')
    .map((ev) => ({ startTime: ev.startTime, keyId: ev.keyId }));
  return renderActionTimelineWav(triggers, totalDurationSec, sfx);
}

/**
 * Renders the birthday timeline audio track as a 48kHz 16-bit stereo WAV Uint8Array.
 */
export function renderBirthdayTimelineWav(
  events: Array<{ type: 'action' | 'pause'; action?: string; startTime: number }>,
  totalDurationSec: number,
  sfx: SfxConfig
): Uint8Array {
  const triggers = events
    .filter((ev) => ev.type === 'action')
    .map((ev) => ({ startTime: ev.startTime, keyId: mapBirthdayActionToKeyId(ev.action) }));
  return renderActionTimelineWav(triggers, totalDurationSec, sfx);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

class LiveSfxPlayer {
  private ctx: AudioContext | null = null;
  private cache = new Map<string, AudioBuffer>();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx({ sampleRate: SFX_SAMPLE_RATE });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  playKey(presetId: SfxPresetId, volume: number, keyId?: KeyId): void {
    if (volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const cacheKey = `${presetId}:${keyId ?? 'DEFAULT'}`;
    let audioBuffer = this.cache.get(cacheKey);
    if (!audioBuffer) {
      const samples = synthesizeKeySfxSamples(presetId, keyId, ctx.sampleRate);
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

  playBirthdayAction(presetId: SfxPresetId, volume: number, action: string): void {
    this.playKey(presetId, volume, mapBirthdayActionToKeyId(action));
  }
}

export const liveSfxPlayer = new LiveSfxPlayer();
