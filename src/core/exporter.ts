import { renderTimelineWav } from './audioSynth.ts';
import {
  formatToBackdrop,
  FRAME_FPS,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  renderFrame
} from './renderer.ts';
import type { ExportFormat, KeyboardStyleConfig, SfxConfig, TimelineEvent } from './types.ts';

export interface ExportProgress {
  phase: 'preparing' | 'rendering' | 'finalizing';
  frame: number;
  totalFrames: number;
  percent: number;
  etaSec: number;
}

export interface ExportResult {
  filename: string;
  outPath: string;
  sizeBytes: number;
  durationMs: number;
}

export interface RunExportParams {
  style: KeyboardStyleConfig;
  events: TimelineEvent[];
  totalDuration: number;
  sfx: SfxConfig;
  format: ExportFormat;
  filename: string;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

export interface RunCustomExportParams {
  renderFrameAtTime: (
    ctx: CanvasRenderingContext2D,
    timeSec: number,
    backdrop: 'transparent' | 'green' | 'black',
    totalDuration: number
  ) => void;
  wavBytes: Uint8Array | null;
  totalDuration: number;
  format: ExportFormat;
  filename: string;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

/**
 * Streams rendered 1080x1920 RGBA frames + optional 48kHz WAV audio over WebSocket
 * to the local Node + FFmpeg server for lossless, frame-accurate video export.
 */
export async function runCustomVideoExport(params: RunCustomExportParams): Promise<ExportResult> {
  const {
    renderFrameAtTime,
    wavBytes,
    totalDuration,
    format,
    filename,
    signal,
    onProgress
  } = params;

  const safeDuration = Math.max(0.5, totalDuration);
  const totalFrames = Math.max(1, Math.ceil(safeDuration * FRAME_FPS));

  onProgress?.({
    phase: 'preparing',
    frame: 0,
    totalFrames,
    percent: 0,
    etaSec: 0
  });

  const canvas = document.createElement('canvas');
  canvas.width = FRAME_WIDTH;
  canvas.height = FRAME_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('无法初始化离屏 Canvas 2D 上下文');
  }

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProto}//${window.location.host}/ws/export`;

  return new Promise<ExportResult>((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';

    let settled = false;
    let currentFrame = 0;
    const renderStartMs = performance.now();
    const backdrop = formatToBackdrop(format);

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close();
        }
      } catch {
        // ignore
      }
      reject(err);
    };

    const onAbort = () => {
      if (settled) return;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'cancel' }));
        }
      } catch {
        // ignore
      }
      fail(new Error('导出已取消'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanupSignal = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    const sendNextFrame = () => {
      if (settled) return;
      if (currentFrame >= totalFrames) {
        onProgress?.({
          phase: 'finalizing',
          frame: totalFrames,
          totalFrames,
          percent: 99,
          etaSec: 0
        });
        ws.send(JSON.stringify({ type: 'finish' }));
        return;
      }

      const timeSec = currentFrame / FRAME_FPS;
      renderFrameAtTime(ctx, timeSec, backdrop, safeDuration);

      const imageData = ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
      ws.send(imageData.data.buffer);
    };

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start',
          width: FRAME_WIDTH,
          height: FRAME_HEIGHT,
          fps: FRAME_FPS,
          totalFrames,
          format,
          filename,
          hasAudio: Boolean(wavBytes)
        })
      );
    };

    ws.onmessage = (event) => {
      if (settled) return;
      if (typeof event.data !== 'string') return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'ready_for_wav' && wavBytes) {
        ws.send(wavBytes.buffer.slice(wavBytes.byteOffset, wavBytes.byteOffset + wavBytes.byteLength));
        return;
      }

      if (msg.type === 'ready') {
        currentFrame = 0;
        sendNextFrame();
        return;
      }

      if (msg.type === 'ack') {
        const doneCount = Number(msg.frame) + 1;
        const elapsedSec = (performance.now() - renderStartMs) / 1000;
        const fpsRate = doneCount > 0 && elapsedSec > 0.05 ? doneCount / elapsedSec : 0;
        const remaining = Math.max(0, totalFrames - doneCount);
        const etaSec = fpsRate > 0 ? remaining / fpsRate : 0;

        onProgress?.({
          phase: 'rendering',
          frame: doneCount,
          totalFrames,
          percent: Math.min(98, Math.round((doneCount / totalFrames) * 98)),
          etaSec
        });

        currentFrame = doneCount;
        // Yield slightly to keep browser UI responsive during heavy ProRes encoding
        if (currentFrame % 4 === 0) {
          requestAnimationFrame(sendNextFrame);
        } else {
          sendNextFrame();
        }
        return;
      }

      if (msg.type === 'done') {
        settled = true;
        cleanupSignal();
        onProgress?.({
          phase: 'finalizing',
          frame: totalFrames,
          totalFrames,
          percent: 100,
          etaSec: 0
        });
        ws.close();
        resolve({
          filename: String(msg.filename ?? ''),
          outPath: String(msg.outPath ?? ''),
          sizeBytes: Number(msg.sizeBytes ?? 0),
          durationMs: Number(msg.durationMs ?? 0)
        });
        return;
      }

      if (msg.type === 'cancelled') {
        cleanupSignal();
        fail(new Error('导出已取消'));
        return;
      }

      if (msg.type === 'error') {
        cleanupSignal();
        fail(new Error(String(msg.message ?? '导出失败')));
      }
    };

    ws.onerror = () => {
      cleanupSignal();
      fail(new Error('无法连接到本地导出服务，请确认后端服务正在运行'));
    };

    ws.onclose = () => {
      if (!settled) {
        cleanupSignal();
        fail(new Error('导出连接意外断开'));
      }
    };
  });
}

/**
 * Keyboard-specific convenience wrapper around runCustomVideoExport.
 */
export async function runVideoExport(params: RunExportParams): Promise<ExportResult> {
  const { style, events, totalDuration, sfx, format, filename, signal, onProgress } = params;
  const safeDuration = Math.max(0.5, totalDuration);
  const hasAudio = sfx.enabled && sfx.volume > 0.001 && events.some((e) => e.type === 'key');
  const wavBytes = hasAudio ? renderTimelineWav(events, safeDuration, sfx) : null;

  return runCustomVideoExport({
    renderFrameAtTime: (ctx, timeSec, backdrop, duration) => {
      renderFrame(ctx, style, events, timeSec, {
        backdrop,
        totalDuration: duration
      });
    },
    wavBytes,
    totalDuration: safeDuration,
    format,
    filename,
    signal,
    onProgress
  });
}
