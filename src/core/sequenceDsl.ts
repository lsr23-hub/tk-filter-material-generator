import { ALL_VALID_KEY_IDS } from './layouts.ts';
import type { DslError, DslParseResult, KeyId, TimelineEvent } from './types.ts';

export const EXAMPLE_SEQUENCE = 'B0.5;Y0.5;O0.5;pause1.3;OK0.5;back0.5';

const KEY_ALIASES: Record<string, KeyId> = {
  BACK: 'BACK',
  BACKSPACE: 'BACK',
  DEL: 'BACK',
  DELETE: 'BACK',
  BS: 'BACK',
  '⌫': 'BACK',
  OK: 'OK',
  ENTER: 'OK',
  RETURN: 'OK',
  CONFIRM: 'OK'
};

function resolveKeyId(rawKey: string): KeyId | null {
  const upper = rawKey.trim().toUpperCase();
  if (KEY_ALIASES[upper]) return KEY_ALIASES[upper];
  if (ALL_VALID_KEY_IDS.has(upper as KeyId)) return upper as KeyId;
  return null;
}

/**
 * Expands one-level repeat expressions like `(B0.3;pause0.2)*2` into flat token strings.
 */
function expandRepeats(rawInput: string): { expanded: string; errors: DslError[] } {
  const errors: DslError[] = [];
  const repeatRegex = /\(([^()]*)\)\s*\*\s*(\d+)/g;
  let result = rawInput;

  // Iteratively expand in case of multiple repeat blocks
  let safety = 0;
  while (repeatRegex.test(result) && safety < 50) {
    safety += 1;
    result = result.replace(/\(([^()]*)\)\s*\*\s*(\d+)/g, (_match, inner: string, countStr: string, offset: number) => {
      const count = Number.parseInt(countStr, 10);
      if (!Number.isFinite(count) || count < 1 || count > 50) {
        errors.push({
          token: `(${inner})*${countStr}`,
          index: offset,
          message: `重复次数必须在 1~50 之间（当前为 ${countStr}）`
        });
        return inner;
      }
      return Array.from({ length: count }, () => inner.trim()).filter(Boolean).join(';');
    });
  }

  return { expanded: result, errors };
}

/**
 * Compiles a DSL sequence string into deterministic TimelineEvents.
 *
 * Supported syntax (case-insensitive, `;` / `,` / newline separated, `#` line comments):
 * - Key with duration: `B0.5`, `B:0.5`, `OK0.5`, `back0.5`, `del0.4`
 * - Key with default duration: `B`, `OK`, `back`
 * - Pause: `pause1.3`, `pause:1.3`, `wait0.8`, `_0.5`
 * - Repeat sugar: `(B0.3;pause0.2)*2`
 */
export function compileDsl(input: string, defaultKeyDuration = 0.45): DslParseResult {
  const safeDefaultDur = clampDuration(defaultKeyDuration, 0.45);
  const errors: DslError[] = [];

  // Strip `#` comments line-by-line while preserving newlines as separators
  const uncommented = input
    .split(/\r?\n/)
    .map((line) => {
      const hashIdx = line.indexOf('#');
      return hashIdx >= 0 ? line.slice(0, hashIdx) : line;
    })
    .join('\n');

  const { expanded, errors: repeatErrors } = expandRepeats(uncommented);
  errors.push(...repeatErrors);

  const rawTokens = expanded
    .split(/[;,\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const events: TimelineEvent[] = [];
  const normalizedParts: string[] = [];
  let cursor = 0;

  rawTokens.forEach((token, idx) => {
    // Pause token: pause1.3 | pause:1.3 | wait1.3 | _1.3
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
        id: `ev-${idx}-pause`,
        type: 'pause',
        startTime: roundTime(cursor),
        duration: rounded,
        endTime: roundTime(cursor + rounded),
        rawToken: token
      });
      cursor = roundTime(cursor + rounded);
      normalizedParts.push(`pause${formatSeconds(rounded)}`);
      return;
    }

    // Key token: B0.5 | B:0.5 | OK0.5 | back0.5 | B
    const keyMatch = token.match(/^([a-zA-Z]+|⌫)\s*:?\s*(\d+(?:\.\d+)?|\.\d+)?s?$/);
    if (keyMatch) {
      const [, rawKey, rawDur] = keyMatch;
      const keyId = resolveKeyId(rawKey);
      if (!keyId) {
        errors.push({
          token,
          index: idx,
          message: `未识别的按键名 "${rawKey}"（支持 A-Z、OK、back/del）`
        });
        return;
      }
      const dur = rawDur !== undefined ? Number.parseFloat(rawDur) : safeDefaultDur;
      if (!Number.isFinite(dur) || dur <= 0 || dur > 30) {
        errors.push({
          token,
          index: idx,
          message: `按键 "${token}" 持续时长需在 0.01~30 秒之间`
        });
        return;
      }
      const rounded = roundTime(dur);
      events.push({
        id: `ev-${idx}-${keyId}`,
        type: 'key',
        keyId,
        startTime: roundTime(cursor),
        duration: rounded,
        endTime: roundTime(cursor + rounded),
        rawToken: token
      });
      cursor = roundTime(cursor + rounded);
      normalizedParts.push(`${formatKeyTokenName(keyId)}${formatSeconds(rounded)}`);
      return;
    }

    errors.push({
      token,
      index: idx,
      message: `无法解析语法片段 "${token}"，示例：B0.5;pause1.3;OK0.5;back0.5`
    });
  });

  const keyEvents = events.filter((e) => e.type === 'key');

  return {
    events,
    keyEvents,
    totalDuration: roundTime(cursor),
    errors,
    normalizedText: normalizedParts.join(';')
  };
}

export function formatKeyTokenName(keyId: KeyId): string {
  if (keyId === 'BACK') return 'back';
  if (keyId === 'OK') return 'OK';
  return keyId;
}

export function formatSeconds(sec: number): string {
  const rounded = roundTime(sec);
  return Number.isInteger(rounded) ? `${rounded}` : `${Number(rounded.toFixed(2))}`;
}

export function roundTime(sec: number): number {
  return Math.round(sec * 1000) / 1000;
}

function clampDuration(val: number, fallback: number): number {
  if (!Number.isFinite(val) || val <= 0 || val > 30) return fallback;
  return roundTime(val);
}

export function eventsToDsl(events: TimelineEvent[]): string {
  return events
    .map((ev) => {
      if (ev.type === 'pause') {
        return `pause${formatSeconds(ev.duration)}`;
      }
      return `${formatKeyTokenName(ev.keyId ?? 'A')}${formatSeconds(ev.duration)}`;
    })
    .join(';');
}

export function formatTimecode(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  const secStr = secs.toFixed(2).padStart(5, '0');
  return mins > 0 ? `${String(mins).padStart(2, '0')}:${secStr}` : `${secStr}s`;
}

const PAUSE_TOKEN_REGEX = /^(?:pause|wait|p|_)\s*:?\s*(\d+(?:\.\d+)?|\.\d+)s?$/i;

/**
 * Appends a pause token or increments the trailing pause if the sequence already ends with one.
 */
export function smartAddPause(sequenceText: string, stepSec = 0.5): string {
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

/**
 * Removes the last token (key or pause) from the sequence string.
 */
export function removeLastToken(sequenceText: string): string {
  const cleaned = sequenceText.replace(/[\s;,]+$/g, '');
  if (!cleaned) return '';

  const sepMatch = cleaned.match(/([\s\S]*)[;,\n][^;,\n]*$/);
  if (!sepMatch) return '';
  return sepMatch[1].replace(/[\s;,]+$/g, '');
}

/**
 * Normalizes casing/separators and merges consecutive pause tokens into clean canonical DSL.
 * Returns the original string untouched if there are syntax errors.
 */
export function normalizeSequenceText(sequenceText: string, defaultKeyDuration = 0.45): string {
  const parsed = compileDsl(sequenceText, defaultKeyDuration);
  if (parsed.errors.length > 0 || parsed.events.length === 0) {
    return sequenceText;
  }

  const merged: TimelineEvent[] = [];
  for (const ev of parsed.events) {
    const prev = merged[merged.length - 1];
    if (ev.type === 'pause' && prev && prev.type === 'pause') {
      const dur = roundTime(prev.duration + ev.duration);
      prev.duration = dur;
      prev.endTime = roundTime(prev.startTime + dur);
    } else {
      merged.push({ ...ev });
    }
  }

  return eventsToDsl(merged);
}

/**
 * Formats a TimelineEvent as a compact block label (e.g. M0.45, pause1.3, OK0.5).
 */
export function formatEventChipLabel(ev: TimelineEvent): string {
  if (ev.type === 'pause') {
    return `pause${formatSeconds(ev.duration)}`;
  }
  return `${formatKeyTokenName(ev.keyId ?? 'A')}${formatSeconds(ev.duration)}`;
}

/**
 * Reorders an array of TimelineEvents by dragging `fromIndex` before or after `targetIndex`.
 */
export function reorderTimelineEvents(
  events: TimelineEvent[],
  fromIndex: number,
  targetIndex: number,
  position: 'before' | 'after'
): TimelineEvent[] {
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

/**
 * Wraps a compiled middle DSL sequence with non-deletable leading and trailing pauses.
 */
export function composeFullTimeline(
  middleParse: DslParseResult,
  leadPauseSec: number,
  tailPauseSec: number
): DslParseResult {
  const safeLead = Number.isFinite(leadPauseSec) ? Math.max(0, Math.min(30, roundTime(leadPauseSec))) : 0;
  const safeTail = Number.isFinite(tailPauseSec) ? Math.max(0, Math.min(30, roundTime(tailPauseSec))) : 0;

  const events: TimelineEvent[] = [];
  let cursor = 0;

  if (safeLead > 0) {
    events.push({
      id: 'bookend-lead',
      type: 'pause',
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
      id: 'bookend-tail',
      type: 'pause',
      startTime,
      duration: safeTail,
      endTime,
      rawToken: `tail${formatSeconds(safeTail)}`
    });
    cursor = endTime;
  }

  const keyEvents = events.filter((e) => e.type === 'key');

  return {
    events,
    keyEvents,
    totalDuration: roundTime(cursor),
    errors: middleParse.errors,
    normalizedText: middleParse.normalizedText
  };
}

/**
 * Removes the event at `index` from a TimelineEvent list.
 */
export function removeEventAtIndex(events: TimelineEvent[], index: number): TimelineEvent[] {
  if (index < 0 || index >= events.length) return events;
  return [...events.slice(0, index), ...events.slice(index + 1)];
}

export function sanitizeNameLetters(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '');
}

export interface GenerateKeyboardNameSequenceParams {
  name: string;
  keyDuration: number;
  includeOk?: boolean;
  pauseBeforeOkSec?: number;
}

/**
 * Generates a keyboard typing DSL sequence from an English name (letters A-Z),
 * optionally pausing briefly and clicking OK at the end.
 */
export function generateKeyboardNameSequence(params: GenerateKeyboardNameSequenceParams): string {
  const { name, keyDuration, includeOk = true, pauseBeforeOkSec = 0.35 } = params;
  const letters = sanitizeNameLetters(name);
  if (!letters) return '';

  const safeDur = formatSeconds(clampDuration(keyDuration, 0.45));
  const tokens = Array.from(letters, (ch) => `${ch}${safeDur}`);

  if (includeOk) {
    const safePause = formatSeconds(Math.max(0.05, roundTime(pauseBeforeOkSec)));
    tokens.push(`pause${safePause}`, `OK${safeDur}`);
  }

  return tokens.join(';');
}
