import { DEFAULT_SFX_CONFIG } from '../presets.ts';
import type { SfxConfig } from '../types.ts';
import {
  DEFAULT_BIRTHDAY_SEQUENCE,
  DEFAULT_INITIAL_DATE,
  DEFAULT_TARGET_DATE
} from './birthdayDsl.ts';
import { DEFAULT_BIRTHDAY_STYLE_CONFIG } from './birthdayRenderer.ts';
import type { BirthdayPreset, BirthdayStyleConfig, DateValue } from './birthdayTypes.ts';

const BIRTHDAY_PRESETS_STORAGE_KEY = 'tiktok-birthday-studio:presets:v1';
const BIRTHDAY_STATE_STORAGE_KEY = 'tiktok-birthday-studio:last-state:v1';

export const BUILT_IN_BIRTHDAY_PRESETS: BirthdayPreset[] = [
  {
    id: 'bday-builtin-coral',
    name: '参考图经典珊瑚红（推荐）',
    builtIn: true,
    style: { ...DEFAULT_BIRTHDAY_STYLE_CONFIG },
    sfx: { ...DEFAULT_SFX_CONFIG },
    initialDate: { ...DEFAULT_INITIAL_DATE },
    sequenceText: DEFAULT_BIRTHDAY_SEQUENCE
  },
  {
    id: 'bday-builtin-tiktok-md',
    name: 'TikTok 玫红 · 月日模式',
    builtIn: true,
    style: {
      ...DEFAULT_BIRTHDAY_STYLE_CONFIG,
      displayMode: 'md',
      colorThemeId: 'tiktok-pink',
      accentColor: '#FE2C55'
    },
    sfx: { enabled: true, presetId: 'bubble', volume: 0.8 },
    initialDate: { ...DEFAULT_INITIAL_DATE },
    sequenceText: 'M+0.35;M+0.35;pause0.25;D+0.35;D+0.35;D+0.35;pause0.35;OK0.8'
  },
  {
    id: 'bday-builtin-night-ym',
    name: '极简暗夜 · 年月模式',
    builtIn: true,
    style: {
      ...DEFAULT_BIRTHDAY_STYLE_CONFIG,
      displayMode: 'ym',
      dateFormat: 'num',
      colorThemeId: 'night-ink',
      accentColor: '#262B3A',
      barBgColor: '#F8FAFC',
      textColor: '#0F172A'
    },
    sfx: { enabled: true, presetId: 'soft-tap', volume: 0.72 },
    initialDate: { ...DEFAULT_INITIAL_DATE },
    sequenceText: 'Y-0.35;Y-0.35;pause0.25;M+0.35;M+0.35;pause0.35;OK0.8'
  },
  {
    id: 'bday-builtin-christmas',
    name: '圣诞红绿 · 冬青圣诞帽',
    builtIn: true,
    style: {
      ...DEFAULT_BIRTHDAY_STYLE_CONFIG,
      colorThemeId: 'christmas-classic',
      accentColor: '#C82333',
      barBgColor: '#FFFDF7',
      textColor: '#14532D',
      symbolColor: '#FFFFFF'
    },
    sfx: { ...DEFAULT_SFX_CONFIG },
    initialDate: { ...DEFAULT_INITIAL_DATE },
    sequenceText: DEFAULT_BIRTHDAY_SEQUENCE
  }
];

export interface PersistedBirthdayState {
  initialDate: DateValue;
  targetDate: DateValue;
  autoInitialDate?: boolean;
  sequenceText: string;
  leadPauseSec: number;
  tailPauseSec: number;
  defaultStepDuration: number;
  style: BirthdayStyleConfig;
  sfx: SfxConfig;
}

export function loadBirthdayUserPresets(): BirthdayPreset[] {
  try {
    const raw = localStorage.getItem(BIRTHDAY_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBirthdayUserPresets(presets: BirthdayPreset[]): void {
  try {
    localStorage.setItem(BIRTHDAY_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLastBirthdayState(): Partial<PersistedBirthdayState> | null {
  try {
    const raw = localStorage.getItem(BIRTHDAY_STATE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PersistedBirthdayState>;
  } catch {
    return null;
  }
}

export function saveLastBirthdayState(state: PersistedBirthdayState): void {
  try {
    localStorage.setItem(BIRTHDAY_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export { DEFAULT_TARGET_DATE };
