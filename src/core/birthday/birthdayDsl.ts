import { formatSeconds, roundTime } from '../sequenceDsl.ts';
import type {
  BirthdayActionId,
  BirthdayDateFormat,
  BirthdayDisplayMode,
  BirthdayDslError,
  BirthdayDslParseResult,
  BirthdayField,
  BirthdayTimelineEvent,
  DateValue
} from './birthdayTypes.ts';

export const MONTH_NAMES_EN = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'
] as const;

export const DEFAULT_INITIAL_DATE: DateValue = { year: 2020, month: 1, day: 9 };
export const DEFAULT_TARGET_DATE: DateValue = { year: 2002, month: 5, day: 18 };

export const DEFAULT_BIRTHDAY_SEQUENCE =
  'M+0.35;M+0.35;pause0.25;D+0.35;D+0.35;D+0.35;pause0.25;Y-0.35;Y-0.35;pause0.35;OK0.8';

export function daysInMonth(year: number, month: number): number {
  const safeMonth = Math.max(1, Math.min(12, Math.floor(month)));
  const safeYear = Math.floor(year);
  return new Date(safeYear, safeMonth, 0).getDate();
}

export function clampDateValue(date: DateValue, minYear = 1950, maxYear = 2030): DateValue {
  const year = Math.max(minYear, Math.min(maxYear, Math.round(date.year || 2000)));
  const month = Math.max(1, Math.min(12, Math.round(date.month || 1)));
  const maxDay = daysInMonth(year, month);
  const day = Math.max(1, Math.min(maxDay, Math.round(date.day || 1)));
  return { year, month, day };
}

export function getVisibleFields(
  displayMode: BirthdayDisplayMode,
  dateFormat: BirthdayDateFormat
): BirthdayField[] {
  if (displayMode === 'md') {
    return ['month', 'day'];
  }
  if (displayMode === 'ym') {
    return dateFormat === 'en' ? ['month', 'year'] : ['year', 'month'];
  }
  // ymd
  return dateFormat === 'en' ? ['month', 'day', 'year'] : ['year', 'month', 'day'];
}

export function formatFieldValue(
  field: BirthdayField,
  date: DateValue,
  dateFormat: BirthdayDateFormat
): string {
  if (field === 'month') {
    if (dateFormat === 'num') {
      return String(date.month).padStart(2, '0');
    }
    return MONTH_NAMES_EN[(date.month - 1 + 12) % 12] ?? 'JAN';
  }
  if (field === 'day') {
    if (dateFormat === 'num') {
      return String(date.day).padStart(2, '0');
    }
    return String(date.day);
  }
  return String(date.year);
}

export function applyBirthdayAction(
  date: DateValue,
  action: BirthdayActionId,
  minYear = 1950,
  maxYear = 2030
): DateValue {
  const base = clampDateValue(date, minYear, maxYear);
  if (action === 'OK') return base;

  if (action === 'M+' || action === 'M-') {
    const delta = action === 'M+' ? 1 : -1;
    const nextMonth = ((base.month - 1 + delta + 12) % 12) + 1;
    const maxDay = daysInMonth(base.year, nextMonth);
    return {
      year: base.year,
      month: nextMonth,
      day: Math.min(base.day, maxDay)
    };
  }

  if (action === 'D+' || action === 'D-') {
    const maxDay = daysInMonth(base.year, base.month);
    const delta = action === 'D+' ? 1 : -1;
    const nextDay = ((base.day - 1 + delta + maxDay) % maxDay) + 1;
    return {
      year: base.year,
      month: base.month,
      day: nextDay
    };
  }

  const nextYear =
    action === 'Y+'
      ? Math.min(maxYear, base.year + 1)
      : Math.max(minYear, base.year - 1);
  const maxDay = daysInMonth(nextYear, base.month);
  return {
    year: nextYear,
    month: base.month,
    day: Math.min(base.day, maxDay)
  };
}

export function formatBirthdayDateSummary(
  date: DateValue,
  displayMode: BirthdayDisplayMode,
  dateFormat: BirthdayDateFormat
): string {
  const fields = getVisibleFields(displayMode, dateFormat);
  return fields.map((f) => formatFieldValue(f, date, dateFormat)).join(' ');
}

const ACTION_ALIASES: Record<string, BirthdayActionId> = {
  'M+': 'M+',
  'MONTH+': 'M+',
  'M-': 'M-',
  'MONTH-': 'M-',
  'D+': 'D+',
  'DAY+': 'D+',
  'D-': 'D-',
  'DAY-': 'D-',
  'Y+': 'Y+',
  'YEAR+': 'Y+',
  'Y-': 'Y-',
  'YEAR-': 'Y-',
  OK: 'OK',
  ENTER: 'OK',
  CONFIRM: 'OK'
};

function resolveBirthdayAction(raw: string): BirthdayActionId | null {
  return ACTION_ALIASES[raw.trim().toUpperCase()] ?? null;
}

function expandRepeats(rawInput: string): { expanded: string; errors: BirthdayDslError[] } {
  const errors: BirthdayDslError[] = [];
  const repeatRegex = /\(([^()]*)\)\s*\*\s*(\d+)/g;
  let result = rawInput;
  let safety = 0;

  while (repeatRegex.test(result) && safety < 50) {
    safety += 1;
    result = result.replace(
      /\(([^()]*)\)\s*\*\s*(\d+)/g,
      (_match, inner: string, countStr: string, offset: number) => {
        const count = Number.parseInt(countStr, 10);
        if (!Number.isFinite(count) || count < 1 || count > 120) {
          errors.push({
            token: `(${inner})*${countStr}`,
            index: offset,
            message: `重复次数必须在 1~120 之间（当前为 ${countStr}）`
          });
          return inner;
        }
        return Array.from({ length: count }, () => inner.trim())
          .filter(Boolean)
          .join(';');
      }
    );
  }

  return { expanded: result, errors };
}

function clampStepDuration(val: number, fallback: number): number {
  if (!Number.isFinite(val) || val <= 0 || val > 30) return fallback;
  return roundTime(val);
}

/**
 * Compiles birthday sequence DSL into deterministic BirthdayTimelineEvents.
 * Supported tokens:
 * - Actions: M+0.35, M-0.35, D+0.35, D-0.35, Y+0.35, Y-0.35, OK0.8 (duration optional)
 * - Pauses: pause0.5, wait0.5, p0.5, _0.5
 * - Repeats: (D+0.25)*5
 */
export function compileBirthdayDsl(input: string, defaultStepDuration = 0.35): BirthdayDslParseResult {
  const safeDefaultDur = clampStepDuration(defaultStepDuration, 0.35);
  const errors: BirthdayDslError[] = [];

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

  const events: BirthdayTimelineEvent[] = [];
  const normalizedParts: string[] = [];
  let cursor = 0;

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
        id: `bday-${idx}-pause`,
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

    const actionMatch = token.match(/^([a-zA-Z]+[+-]?)\s*:?\s*(\d+(?:\.\d+)?|\.\d+)?s?$/);
    if (actionMatch) {
      const [, rawAction, rawDur] = actionMatch;
      const action = resolveBirthdayAction(rawAction);
      if (!action) {
        errors.push({
          token,
          index: idx,
          message: `未识别的动作 "${rawAction}"（支持 M+/M-/D+/D-/Y+/Y-/OK）`
        });
        return;
      }
      const dur = rawDur !== undefined ? Number.parseFloat(rawDur) : safeDefaultDur;
      if (!Number.isFinite(dur) || dur <= 0 || dur > 30) {
        errors.push({
          token,
          index: idx,
          message: `动作 "${token}" 持续时长需在 0.01~30 秒之间`
        });
        return;
      }
      const rounded = roundTime(dur);
      events.push({
        id: `bday-${idx}-${action}`,
        type: 'action',
        action,
        startTime: roundTime(cursor),
        duration: rounded,
        endTime: roundTime(cursor + rounded),
        rawToken: token
      });
      cursor = roundTime(cursor + rounded);
      normalizedParts.push(`${action}${formatSeconds(rounded)}`);
      return;
    }

    errors.push({
      token,
      index: idx,
      message: `无法解析语法片段 "${token}"，示例：M+0.35;D-0.35;Y+0.35;pause0.5;OK0.8`
    });
  });

  const actionEvents = events.filter((e) => e.type === 'action');

  return {
    events,
    actionEvents,
    totalDuration: roundTime(cursor),
    errors,
    normalizedText: normalizedParts.join(';')
  };
}

export function composeFullBirthdayTimeline(
  middleParse: BirthdayDslParseResult,
  leadPauseSec: number,
  tailPauseSec: number
): BirthdayDslParseResult {
  const safeLead = Number.isFinite(leadPauseSec) ? Math.max(0, Math.min(30, roundTime(leadPauseSec))) : 0;
  const safeTail = Number.isFinite(tailPauseSec) ? Math.max(0, Math.min(30, roundTime(tailPauseSec))) : 0;

  const events: BirthdayTimelineEvent[] = [];
  let cursor = 0;

  if (safeLead > 0) {
    events.push({
      id: 'bday-bookend-lead',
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
      id: 'bday-bookend-tail',
      type: 'pause',
      startTime,
      duration: safeTail,
      endTime,
      rawToken: `tail${formatSeconds(safeTail)}`
    });
    cursor = endTime;
  }

  return {
    events,
    actionEvents: events.filter((e) => e.type === 'action'),
    totalDuration: roundTime(cursor),
    errors: middleParse.errors,
    normalizedText: middleParse.normalizedText
  };
}

export function birthdayEventsToDsl(events: BirthdayTimelineEvent[]): string {
  return events
    .map((ev) => {
      if (ev.type === 'pause') {
        return `pause${formatSeconds(ev.duration)}`;
      }
      return `${ev.action ?? 'OK'}${formatSeconds(ev.duration)}`;
    })
    .join(';');
}

export function formatBirthdayChipLabel(ev: BirthdayTimelineEvent): string {
  if (ev.type === 'pause') {
    return `pause${formatSeconds(ev.duration)}`;
  }
  const durStr = formatSeconds(ev.duration);
  switch (ev.action) {
    case 'M+':
      return `月+${durStr}`;
    case 'M-':
      return `月-${durStr}`;
    case 'D+':
      return `日+${durStr}`;
    case 'D-':
      return `日-${durStr}`;
    case 'Y+':
      return `年+${durStr}`;
    case 'Y-':
      return `年-${durStr}`;
    default:
      return `OK${durStr}`;
  }
}

export function formatBirthdayShortLabel(action?: BirthdayActionId): string {
  switch (action) {
    case 'M+':
      return '月+';
    case 'M-':
      return '月-';
    case 'D+':
      return '日+';
    case 'D-':
      return '日-';
    case 'Y+':
      return '年+';
    case 'Y-':
      return '年-';
    case 'OK':
      return 'OK';
    default:
      return '';
  }
}

const PAUSE_TOKEN_REGEX = /^(?:pause|wait|p|_)\s*:?\s*(\d+(?:\.\d+)?|\.\d+)s?$/i;

export function smartAddBirthdayPause(sequenceText: string, stepSec = 0.5): string {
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

export function removeLastBirthdayToken(sequenceText: string): string {
  const cleaned = sequenceText.replace(/[\s;,]+$/g, '');
  if (!cleaned) return '';
  const sepMatch = cleaned.match(/([\s\S]*)[;,\n][^;,\n]*$/);
  if (!sepMatch) return '';
  return sepMatch[1].replace(/[\s;,]+$/g, '');
}

export function reorderBirthdayEvents(
  events: BirthdayTimelineEvent[],
  fromIndex: number,
  targetIndex: number,
  position: 'before' | 'after'
): BirthdayTimelineEvent[] {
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

export function removeBirthdayEventAtIndex(
  events: BirthdayTimelineEvent[],
  index: number
): BirthdayTimelineEvent[] {
  if (index < 0 || index >= events.length) return events;
  return [...events.slice(0, index), ...events.slice(index + 1)];
}

export interface GenerateBirthdaySequenceParams {
  initialDate: DateValue;
  targetDate: DateValue;
  displayMode: BirthdayDisplayMode;
  dateFormat: BirthdayDateFormat;
  stepDuration: number;
  fieldPauseSec?: number;
  includeOk?: boolean;
  okDuration?: number;
  minYear?: number;
  maxYear?: number;
}

function getOrderedExecutionFields(
  displayMode: BirthdayDisplayMode,
  dateFormat: BirthdayDateFormat,
  goal: DateValue
): BirthdayField[] {
  const orderedFields = [...getVisibleFields(displayMode, dateFormat)];
  // If Feb 29 is the target day, adjust year before day so Feb has 29 days
  if (
    orderedFields.includes('day') &&
    orderedFields.includes('year') &&
    goal.month === 2 &&
    goal.day === 29
  ) {
    const dayIdx = orderedFields.indexOf('day');
    const yearIdx = orderedFields.indexOf('year');
    if (dayIdx < yearIdx) {
      orderedFields[dayIdx] = 'year';
      orderedFields[yearIdx] = 'day';
    }
  }
  return orderedFields;
}

function getFieldSteps(
  cur: DateValue,
  field: BirthdayField,
  goal: DateValue
): { action: BirthdayActionId; count: number } {
  if (field === 'month') {
    const forward = (goal.month - cur.month + 12) % 12;
    const backward = (cur.month - goal.month + 12) % 12;
    return {
      action: forward <= backward ? 'M+' : 'M-',
      count: Math.min(forward, backward)
    };
  }
  if (field === 'year') {
    const diff = goal.year - cur.year;
    return {
      action: diff >= 0 ? 'Y+' : 'Y-',
      count: Math.abs(diff)
    };
  }
  const maxDay = daysInMonth(cur.year, cur.month);
  const clampedGoalDay = Math.min(goal.day, maxDay);
  const forward = (clampedGoalDay - cur.day + maxDay) % maxDay;
  const backward = (cur.day - clampedGoalDay + maxDay) % maxDay;
  return {
    action: forward <= backward ? 'D+' : 'D-',
    count: Math.min(forward, backward)
  };
}

/**
 * Generates an optimal `+`/`-` click sequence from initialDate to targetDate
 * matching the visible fields in the active displayMode & dateFormat.
 */
export function generateBirthdaySequence(params: GenerateBirthdaySequenceParams): string {
  const {
    initialDate,
    targetDate,
    displayMode,
    dateFormat,
    stepDuration,
    fieldPauseSec = 0.25,
    includeOk = true,
    okDuration = 0.8,
    minYear = 1950,
    maxYear = 2030
  } = params;

  const safeDur = formatSeconds(clampStepDuration(stepDuration, 0.35));
  const safePause = formatSeconds(Math.max(0.05, roundTime(fieldPauseSec)));
  const safeOkDur = formatSeconds(clampStepDuration(okDuration, 0.8));

  const start = clampDateValue(initialDate, minYear, maxYear);
  const goal = clampDateValue(targetDate, minYear, maxYear);
  const orderedFields = getOrderedExecutionFields(displayMode, dateFormat, goal);

  let cur: DateValue = { ...start };
  const groups: string[][] = [];

  for (const field of orderedFields) {
    const { action, count } = getFieldSteps(cur, field, goal);
    const steps: string[] = [];
    for (let i = 0; i < count; i++) {
      steps.push(`${action}${safeDur}`);
      cur = applyBirthdayAction(cur, action, minYear, maxYear);
    }
    if (steps.length > 0) {
      groups.push(steps);
    }
  }

  const tokens: string[] = [];
  groups.forEach((group, idx) => {
    if (idx > 0) {
      tokens.push(`pause${safePause}`);
    }
    tokens.push(...group);
  });

  if (includeOk) {
    if (tokens.length > 0) {
      tokens.push(`pause${formatSeconds(Math.max(0.25, fieldPauseSec))}`);
    }
    tokens.push(`OK${safeOkDur}`);
  }

  return tokens.join(';');
}

export interface DeriveAutoInitialDateParams {
  targetDate: DateValue;
  displayMode: BirthdayDisplayMode;
  dateFormat: BirthdayDateFormat;
  minYear?: number;
  maxYear?: number;
}

const AUTO_STEP_OFFSETS = [-4, -3, -2, 2, 3, 4] as const;

function pickRandomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Derives a random initial date from targetDate such that every visible field
 * requires between 2 and 4 clicks to reach targetDate under generateBirthdaySequence.
 */
export function deriveAutoInitialDate(params: DeriveAutoInitialDateParams): DateValue {
  const {
    targetDate,
    displayMode,
    dateFormat,
    minYear = 1950,
    maxYear = 2030
  } = params;

  const goal = clampDateValue(targetDate, minYear, maxYear);

  // 1. Year (preserved as goal.year in md mode so leap-day Feb 29 remains valid)
  let startYear = goal.year;
  if (displayMode !== 'md') {
    const validYearOffsets = AUTO_STEP_OFFSETS.filter(
      (d) => goal.year + d >= minYear && goal.year + d <= maxYear
    );
    if (validYearOffsets.length > 0) {
      startYear = goal.year + pickRandomItem(validYearOffsets);
    }
  }

  // 2. Month (all 3 modes include month; cyclic distance 2..4 < 6 is always shortest)
  const monthOffset = pickRandomItem(AUTO_STEP_OFFSETS);
  const startMonth = ((goal.month - 1 + monthOffset + 12) % 12) + 1;

  // 3. Day (simulate prefix fields in execution order so intermediate month/year clamping is exact)
  const startMaxDay = daysInMonth(startYear, startMonth);
  let startDay = Math.min(goal.day, startMaxDay);

  if (displayMode !== 'ym') {
    const orderedFields = getOrderedExecutionFields(displayMode, dateFormat, goal);
    const dayIdx = orderedFields.indexOf('day');
    const prefixFields = dayIdx >= 0 ? orderedFields.slice(0, dayIdx) : [];

    const allValid: number[] = [];
    const unclampedValid: number[] = [];

    for (let d = 1; d <= startMaxDay; d++) {
      let cur: DateValue = { year: startYear, month: startMonth, day: d };
      for (const field of prefixFields) {
        const { action, count } = getFieldSteps(cur, field, goal);
        for (let i = 0; i < count; i++) {
          cur = applyBirthdayAction(cur, action, minYear, maxYear);
        }
      }
      const { count } = getFieldSteps(cur, 'day', goal);
      if (count >= 2 && count <= 4) {
        allValid.push(d);
        if (cur.day === d) {
          unclampedValid.push(d);
        }
      }
    }

    const pool = unclampedValid.length > 0 ? unclampedValid : allValid;
    if (pool.length > 0) {
      startDay = pickRandomItem(pool);
    }
  }

  return {
    year: startYear,
    month: startMonth,
    day: startDay
  };
}
