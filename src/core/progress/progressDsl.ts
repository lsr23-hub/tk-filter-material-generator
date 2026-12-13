import { formatSeconds, roundTime } from '../sequenceDsl.ts';
import type {
  ProgressDslError,
  ProgressDslParseResult,
  ProgressSpeedPreset,
  ProgressTickItem,
  ProgressTimelineEvent
} from './progressTypes.ts';

export const SPEED_PRESET_DURATIONS: Record<ProgressSpeedPreset, number> = {
  slow: 3.2,
  medium: 2.0,
  fast: 1.0
};

export const DEFAULT_PROGRESS_TICKS: ProgressTickItem[] = [
  { id: 'tick-1', label: 'EXTREMELY RARE', imageDataUrl: null },
  { id: 'tick-2', label: 'VERY RARE', imageDataUrl: null },
  { id: 'tick-3', label: 'RARE', imageDataUrl: null },
  { id: 'tick-4', label: 'COMMON', imageDataUrl: null },
  { id: 'tick-5', label: 'VERY COMMON', imageDataUrl: null }
];

export const DEFAULT_PROGRESS_SEQUENCE = 'to76:2';
export const OVERSHOOT_PROGRESS_SEQUENCE = 'to88:1.4;pause0.2;to74:0.65';

/**
 * Returns the vertical percentage (0..100) for tick `index` out of `totalCount`
 * ordered top-to-bottom (index 0 = 94%, last index = 6%).
 */
export function getTickPercent(index: number, totalCount: number): number {
  if (totalCount <= 1) return 50;
  const topPct = 94;
  const bottomPct = 6;
  const ratio = (totalCount - 1 - index) / (totalCount - 1);
  return Math.round(bottomPct + ratio * (topPct - bottomPct));
}

function clampPercent(val: number): number {
  return Math.round(Math.max(0, Math.min(100, val)) * 100) / 100;
}

function clampDuration(val: number, fallback: number): number {
  if (!Number.isFinite(val) || val < 0.05 || val > 30) return fallback;
  return roundTime(val);
}

/**
 * Compiles progress bar DSL into deterministic ProgressTimelineEvents.
 *
 * Supported tokens (`;` / `,` / newline separated, `#` comments):
 * - Move: `to76:2.0`, `to76%2.0s`, `76:2.0`, `to76` (uses defaultDuration)
 * - Pause: `pause0.5`, `wait0.5`, `p0.5`, `_0.5`
 */
export function compileProgressDsl(
  input: string,
  defaultDuration = 2.0
): ProgressDslParseResult {
  const safeDefaultDur = clampDuration(defaultDuration, 2.0);
  const errors: ProgressDslError[] = [];

  const uncommented = input
    .split(/\r?\n/)
    .map((line) => {
      const hashIdx = line.indexOf('#');
      return hashIdx >= 0 ? line.slice(0, hashIdx) : line;
    })
    .join('\n');

  const rawTokens = uncommented
    .split(/[;,\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const events: ProgressTimelineEvent[] = [];
  const normalizedParts: string[] = [];
  let cursorTime = 0;
  let currentPercent = 0;

  rawTokens.forEach((token, idx) => {
    const pauseMatch = token.match(/^(?:pause|wait|p|_)\s*:?\s*(\d+(?:\.\d+)?|\.\d+)s?$/i);
    if (pauseMatch) {
      const dur = Number.parseFloat(pauseMatch[1]);
      if (!Number.isFinite(dur) || dur <= 0 || dur > 60) {
        errors.push({
          token,
          index: idx,
          message: `停顿时长 "${token}" 需在 0.01~60 秒之间`
        });
        return;
      }
      const rounded = roundTime(dur);
      events.push({
        id: `prog-${idx}-pause`,
        type: 'pause',
        fromPercent: currentPercent,
        toPercent: currentPercent,
        startTime: roundTime(cursorTime),
        duration: rounded,
        endTime: roundTime(cursorTime + rounded),
        rawToken: token
      });
      cursorTime = roundTime(cursorTime + rounded);
      normalizedParts.push(`pause${formatSeconds(rounded)}`);
      return;
    }

    const moveMatch = token.match(
      /^(?:to\s*)?(\d+(?:\.\d+)?|\.\d+)\s*%?(?:\s*[:@]\s*(\d+(?:\.\d+)?|\.\d+)s?)?$/i
    );
    if (moveMatch) {
      const rawPct = Number.parseFloat(moveMatch[1]);
      if (!Number.isFinite(rawPct) || rawPct < 0 || rawPct > 100) {
        errors.push({
          token,
          index: idx,
          message: `进度百分比 "${token}" 需在 0~100 之间`
        });
        return;
      }
      const rawDur = moveMatch[2] !== undefined ? Number.parseFloat(moveMatch[2]) : safeDefaultDur;
      if (!Number.isFinite(rawDur) || rawDur < 0.05 || rawDur > 30) {
        errors.push({
          token,
          index: idx,
          message: `变化时长 "${token}" 需在 0.05~30 秒之间`
        });
        return;
      }
      const targetPct = clampPercent(rawPct);
      const roundedDur = roundTime(rawDur);
      events.push({
        id: `prog-${idx}-move`,
        type: 'move',
        fromPercent: currentPercent,
        toPercent: targetPct,
        startTime: roundTime(cursorTime),
        duration: roundedDur,
        endTime: roundTime(cursorTime + roundedDur),
        rawToken: token
      });
      currentPercent = targetPct;
      cursorTime = roundTime(cursorTime + roundedDur);
      normalizedParts.push(`to${formatSeconds(targetPct)}:${formatSeconds(roundedDur)}`);
      return;
    }

    errors.push({
      token,
      index: idx,
      message: `无法解析片段 "${token}"，示例：to76:2.0;pause0.3;to85:0.8`
    });
  });

  return {
    events,
    moveEvents: events.filter((e) => e.type === 'move'),
    totalDuration: roundTime(cursorTime),
    finalPercent: currentPercent,
    errors,
    normalizedText: normalizedParts.join(';')
  };
}

export function composeFullProgressTimeline(
  middleParse: ProgressDslParseResult,
  leadPauseSec: number,
  tailPauseSec: number
): ProgressDslParseResult {
  const safeLead = Number.isFinite(leadPauseSec) ? Math.max(0, Math.min(30, roundTime(leadPauseSec))) : 0;
  const safeTail = Number.isFinite(tailPauseSec) ? Math.max(0, Math.min(30, roundTime(tailPauseSec))) : 0;

  const events: ProgressTimelineEvent[] = [];
  let cursor = 0;

  if (safeLead > 0) {
    events.push({
      id: 'prog-bookend-lead',
      type: 'pause',
      fromPercent: 0,
      toPercent: 0,
      startTime: 0,
      duration: safeLead,
      endTime: safeLead,
      rawToken: `lead${formatSeconds(safeLead)}`
    });
    cursor = safeLead;
  }

  for (const ev of middleParse.events) {
    const startTime = roundTime(cursor);
    const endTime = roundTime(startTime + ev.duration);
    events.push({
      ...ev,
      startTime,
      endTime
    });
    cursor = endTime;
  }

  if (safeTail > 0) {
    const startTime = roundTime(cursor);
    const endTime = roundTime(startTime + safeTail);
    events.push({
      id: 'prog-bookend-tail',
      type: 'pause',
      fromPercent: middleParse.finalPercent,
      toPercent: middleParse.finalPercent,
      startTime,
      duration: safeTail,
      endTime,
      rawToken: `tail${formatSeconds(safeTail)}`
    });
    cursor = endTime;
  }

  return {
    events,
    moveEvents: events.filter((e) => e.type === 'move'),
    totalDuration: roundTime(cursor),
    finalPercent: middleParse.finalPercent,
    errors: middleParse.errors,
    normalizedText: middleParse.normalizedText
  };
}

export function progressEventsToDsl(events: ProgressTimelineEvent[]): string {
  return events
    .map((ev) => {
      if (ev.type === 'pause') {
        return `pause${formatSeconds(ev.duration)}`;
      }
      return `to${formatSeconds(ev.toPercent)}:${formatSeconds(ev.duration)}`;
    })
    .join(';');
}

export function formatProgressChipLabel(ev: ProgressTimelineEvent): string {
  if (ev.type === 'pause') {
    return `pause${formatSeconds(ev.duration)}`;
  }
  return `→${formatSeconds(ev.toPercent)}% · ${formatSeconds(ev.duration)}s`;
}

export function formatProgressShortLabel(ev: ProgressTimelineEvent): string {
  if (ev.type === 'pause') return '';
  return `→${formatSeconds(ev.toPercent)}%`;
}

const PAUSE_TOKEN_REGEX = /^(?:pause|wait|p|_)\s*:?\s*(\d+(?:\.\d+)?|\.\d+)s?$/i;

export function smartAddProgressPause(sequenceText: string, stepSec = 0.5): string {
  const cleaned = sequenceText.replace(/[\s;,]+$/g, '');
  if (!cleaned) {
    return `pause${formatSeconds(stepSec)}`;
  }

  const sepMatch = cleaned.match(/[\s\S]*[;,\n]/);
  const prefix = sepMatch ? sepMatch[0] : '';
  const tail = cleaned.slice(prefix.length).trim();

  const pauseMatch = tail.match(PAUSE_TOKEN_REGEX);
  if (pauseMatch) {
    const prevDur = Number.parseFloat(pauseMatch[1]);
    const nextDur = Math.min(60, roundTime((Number.isFinite(prevDur) ? prevDur : 0) + stepSec));
    return `${prefix}pause${formatSeconds(nextDur)}`;
  }

  return `${cleaned};pause${formatSeconds(stepSec)}`;
}

export function removeLastProgressToken(sequenceText: string): string {
  const cleaned = sequenceText.replace(/[\s;,]+$/g, '');
  if (!cleaned) return '';
  const sepMatch = cleaned.match(/([\s\S]*)[;,\n][^;,\n]*$/);
  if (!sepMatch) return '';
  return sepMatch[1].replace(/[\s;,]+$/g, '');
}

export function reorderProgressEvents(
  events: ProgressTimelineEvent[],
  fromIndex: number,
  targetIndex: number,
  position: 'before' | 'after'
): ProgressTimelineEvent[] {
  if (
    fromIndex < 0 ||
    fromIndex >= events.length ||
    targetIndex < 0 ||
    targetIndex >= events.length
  ) {
    return events;
  }

  let insertAt = position === 'before' ? targetIndex : targetIndex + 1;
  if (fromIndex === insertAt || fromIndex + 1 === insertAt) {
    return events;
  }

  const next = [...events];
  const [moved] = next.splice(fromIndex, 1);
  if (fromIndex < insertAt) {
    insertAt -= 1;
  }
  next.splice(insertAt, 0, moved);
  return next;
}

export function removeProgressEventAtIndex(
  events: ProgressTimelineEvent[],
  index: number
): ProgressTimelineEvent[] {
  if (index < 0 || index >= events.length) return events;
  return [...events.slice(0, index), ...events.slice(index + 1)];
}

export function inferQuickModeValues(middleEvents: ProgressTimelineEvent[]): {
  isSingleStage: boolean;
  targetPercent: number;
  duration: number;
  speedPreset: ProgressSpeedPreset | null;
} {
  const moveEvents = middleEvents.filter((e) => e.type === 'move');
  const isSingleStage = middleEvents.length === 1 && moveEvents.length === 1;
  const lastMove = moveEvents[moveEvents.length - 1];
  const targetPercent = lastMove ? lastMove.toPercent : 76;
  const duration = lastMove ? lastMove.duration : SPEED_PRESET_DURATIONS.medium;

  let speedPreset: ProgressSpeedPreset | null = null;
  if (isSingleStage) {
    if (Math.abs(duration - SPEED_PRESET_DURATIONS.slow) < 0.05) speedPreset = 'slow';
    else if (Math.abs(duration - SPEED_PRESET_DURATIONS.medium) < 0.05) speedPreset = 'medium';
    else if (Math.abs(duration - SPEED_PRESET_DURATIONS.fast) < 0.05) speedPreset = 'fast';
  }

  return {
    isSingleStage,
    targetPercent,
    duration,
    speedPreset
  };
}
