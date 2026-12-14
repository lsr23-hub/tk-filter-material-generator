import { DEFAULT_STYLE_CONFIG } from './renderer.ts';
import { EXAMPLE_SEQUENCE } from './sequenceDsl.ts';
import type { SfxConfig, UserPreset } from './types.ts';

const PRESETS_STORAGE_KEY = 'tiktok-keyboard-studio:presets:v1';
const STATE_STORAGE_KEY = 'tiktok-keyboard-studio:last-state:v1';

export const DEFAULT_SFX_CONFIG: SfxConfig = {
  enabled: true,
  presetId: 'bubble',
  volume: 0.78
};

export const BUILT_IN_PRESETS: UserPreset[] = [
  {
    id: 'builtin-enhanced-reference',
    name: '爆款原图增强（推荐）',
    builtIn: true,
    style: { ...DEFAULT_STYLE_CONFIG },
    sfx: { ...DEFAULT_SFX_CONFIG },
    sequenceText: EXAMPLE_SEQUENCE
  },
  {
    id: 'builtin-strong-pulse',
    name: '强光脉冲波纹（快节奏）',
    builtIn: true,
    style: {
      ...DEFAULT_STYLE_CONFIG,
      effectStyleId: 'glow-ripple',
      borderWidth: 6,
      glowIntensity: 1.55,
      highlightColor: '#FFFFFF'
    },
    sfx: { enabled: true, presetId: 'mechanical', volume: 0.8 }
  },
  {
    id: 'builtin-neon-purple',
    name: '电音霓虹紫光',
    builtIn: true,
    style: {
      ...DEFAULT_STYLE_CONFIG,
      themeId: 'neon-cyber',
      effectStyleId: 'glow-ripple',
      highlightColor: '#FF4FD8',
      glowIntensity: 1.45,
      borderWidth: 5
    },
    sfx: { enabled: true, presetId: 'bubble', volume: 0.8 }
  },
  {
    id: 'builtin-frost-white',
    name: '清透磨砂白底',
    builtIn: true,
    style: {
      ...DEFAULT_STYLE_CONFIG,
      themeId: 'frost-glass',
      effectStyleId: 'enhanced-glow-press',
      highlightColor: '#38BDF8',
      keyOpacity: 0.86,
      glowIntensity: 1.1
    },
    sfx: { enabled: true, presetId: 'soft-tap', volume: 0.72 }
  },
  {
    id: 'builtin-christmas-festive',
    name: '圣诞欢庆 · 雪花星光',
    builtIn: true,
    style: {
      ...DEFAULT_STYLE_CONFIG,
      themeId: 'christmas-festive',
      effectStyleId: 'enhanced-glow-press',
      highlightColor: '#FDE047',
      keyOpacity: 0.90,
      glowIntensity: 1.35
    },
    sfx: { enabled: true, presetId: 'bubble', volume: 0.8 }
  }
];

export function loadUserPresets(): UserPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveUserPresets(presets: UserPreset[]): void {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore quota errors
  }
}

export interface PersistedStudioState {
  sequenceText: string;
  leadPauseSec?: number;
  tailPauseSec?: number;
  defaultKeyDuration: number;
  style: typeof DEFAULT_STYLE_CONFIG;
  sfx: SfxConfig;
}

export function loadLastStudioState(): Partial<PersistedStudioState> | null {
  try {
    const raw = localStorage.getItem(STATE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PersistedStudioState>;
  } catch {
    return null;
  }
}

export function saveLastStudioState(state: PersistedStudioState): void {
  try {
    localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}
