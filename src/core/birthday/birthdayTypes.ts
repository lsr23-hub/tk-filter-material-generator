import type { SfxConfig } from '../types.ts';

export type BirthdayDisplayMode = 'ymd' | 'md' | 'ym';

export type BirthdayDateFormat = 'en' | 'num';

export type BirthdayField = 'month' | 'day' | 'year';

export type BirthdayActionId = 'M+' | 'M-' | 'D+' | 'D-' | 'Y+' | 'Y-' | 'OK';

export interface DateValue {
  year: number;
  month: number;
  day: number;
}

export interface BirthdayTimelineEvent {
  id: string;
  type: 'action' | 'pause';
  action?: BirthdayActionId;
  startTime: number;
  duration: number;
  endTime: number;
  rawToken: string;
}

export interface BirthdayDslError {
  token: string;
  index: number;
  message: string;
}

export interface BirthdayDslParseResult {
  events: BirthdayTimelineEvent[];
  actionEvents: BirthdayTimelineEvent[];
  totalDuration: number;
  errors: BirthdayDslError[];
  normalizedText: string;
}

export interface BirthdayColorTheme {
  id: string;
  name: string;
  accentColor: string;
  barBgColor: string;
  textColor: string;
  symbolColor: string;
}

export interface BirthdayStyleConfig {
  displayMode: BirthdayDisplayMode;
  dateFormat: BirthdayDateFormat;
  colorThemeId: string;
  accentColor: string;
  barBgColor: string;
  textColor: string;
  symbolColor: string;
  /** Vertical center of the birthday picker in 0..1 normalized frame height */
  pickerYRatio: number;
  /** Overall scale (0.65..1.15) */
  scale: number;
  /** Cap shoulder corner radius in 1080p pixels (24..88) */
  cornerRadius: number;
  /** Whether to show the OK confirmation button below the picker */
  showOkButton: boolean;
  /** Vertical center of the OK button in 0..1 normalized frame height */
  okYRatio: number;
  /** Text displayed inside the OK button */
  okLabel: string;
  /** Collapse animation duration in seconds when OK is clicked */
  collapseDuration: number;
  /** Subtle overall fade in/out at start/end of video */
  entranceFade: boolean;
  /** Font family for date values and symbols */
  fontFamily: string;
  minYear: number;
  maxYear: number;
}

export interface BirthdayManualTrigger {
  action: BirthdayActionId;
  startedAt: number;
  duration: number;
  prevDate: DateValue;
  nextDate: DateValue;
  /** When action === 'OK', true = collapsing, false = expanding */
  targetCollapsed?: boolean;
  nonce: number;
}

export interface BirthdayRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BirthdayColumnGeometry {
  field: BirthdayField;
  plusAction: BirthdayActionId;
  minusAction: BirthdayActionId;
  plusRect: BirthdayRect;
  barRect: BirthdayRect;
  minusRect: BirthdayRect;
}

export interface BirthdayGeometry {
  columns: BirthdayColumnGeometry[];
  barBounds: BirthdayRect;
  pickerBounds: BirthdayRect;
  okRect: BirthdayRect & { radius: number };
  capRadius: number;
  capHeight: number;
  barHeight: number;
}

export type BirthdayHitResult =
  | { kind: 'action'; action: BirthdayActionId }
  | { kind: 'collapsed-bar' };

export interface BirthdayActiveStepState {
  field: BirthdayField;
  action: BirthdayActionId;
  direction: 1 | -1;
  prevDate: DateValue;
  nextDate: DateValue;
  progress: number;
}

export interface BirthdayEvaluatedState {
  date: DateValue;
  activeStep: BirthdayActiveStepState | null;
  collapseProgress: number;
  okPressProgress: number;
  isCollapsed: boolean;
}

export interface BirthdayPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  style: BirthdayStyleConfig;
  sfx?: SfxConfig;
  initialDate?: DateValue;
  sequenceText?: string;
}
