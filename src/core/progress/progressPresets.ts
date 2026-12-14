import { DEFAULT_PROGRESS_SEQUENCE, DEFAULT_PROGRESS_TICKS } from './progressDsl.ts';
import { DEFAULT_PROGRESS_STYLE_CONFIG } from './progressRenderer.ts';
import type {
  ProgressPreset,
  ProgressSfxConfig,
  ProgressStyleConfig,
  ProgressTickItem
} from './progressTypes.ts';

const PROGRESS_PRESETS_STORAGE_KEY = 'tiktok-progress-studio:presets:v1';
const PROGRESS_STATE_STORAGE_KEY = 'tiktok-progress-studio:last-state:v1';

export const DEFAULT_PROGRESS_SFX_CONFIG: ProgressSfxConfig = {
  enabled: true,
  presetId: 'tick-climb',
  volume: 0.78
};

export const BUILT_IN_PROGRESS_PRESETS: ProgressPreset[] = [
  {
    id: 'prog-builtin-classic',
    name: '参考图经典玫红（推荐）',
    builtIn: true,
    style: { ...DEFAULT_PROGRESS_STYLE_CONFIG },
    sfx: { ...DEFAULT_PROGRESS_SFX_CONFIG },
    sequenceText: DEFAULT_PROGRESS_SEQUENCE
  },
  {
    id: 'prog-builtin-heat-grad',
    name: '热力绿黄红渐变',
    builtIn: true,
    style: {
      ...DEFAULT_PROGRESS_STYLE_CONFIG,
      fillMode: 'gradient',
      gradientPresetId: 'heat',
      gradientStartColor: '#22C55E',
      gradientMidColor: '#FACC15',
      gradientUseMid: true,
      gradientEndColor: '#FE2C55',
      showPercentReadout: true
    },
    sfx: { enabled: true, presetId: 'tick-climb', volume: 0.8 },
    sequenceText: 'to88:1.4;pause0.2;to74:0.65'
  },
  {
    id: 'prog-builtin-tiktok-neon',
    name: '抖音霓虹渐变',
    builtIn: true,
    style: {
      ...DEFAULT_PROGRESS_STYLE_CONFIG,
      fillMode: 'gradient',
      gradientPresetId: 'tiktok',
      gradientStartColor: '#25F4EE',
      gradientMidColor: '#8B5CF6',
      gradientUseMid: true,
      gradientEndColor: '#FE2C55'
    },
    sfx: { enabled: true, presetId: 'rise-sweep', volume: 0.75 },
    sequenceText: 'to92:2'
  },
  {
    id: 'prog-builtin-christmas',
    name: '圣诞拐杖糖 · 装饰挂球',
    builtIn: true,
    style: {
      ...DEFAULT_PROGRESS_STYLE_CONFIG,
      fillMode: 'christmas',
      christmasVariant: 'candy-cane',
      showBulbHead: true,
      showPercentReadout: true
    },
    sfx: { enabled: true, presetId: 'tick-climb', volume: 0.8 },
    sequenceText: 'to88:1.4;pause0.2;to74:0.65'
  }
];

export interface PersistedProgressState {
  ticks: ProgressTickItem[];
  sequenceText: string;
  leadPauseSec: number;
  tailPauseSec: number;
  style: ProgressStyleConfig;
  sfx: ProgressSfxConfig;
}

export function loadProgressUserPresets(): ProgressPreset[] {
  try {
    const raw = localStorage.getItem(PROGRESS_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProgressUserPresets(presets: ProgressPreset[]): void {
  try {
    localStorage.setItem(PROGRESS_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLastProgressState(): Partial<PersistedProgressState> | null {
  try {
    const raw = localStorage.getItem(PROGRESS_STATE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PersistedProgressState>;
  } catch {
    return null;
  }
}

export function saveLastProgressState(state: PersistedProgressState): void {
  try {
    localStorage.setItem(PROGRESS_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // If large imageDataUrls exceed localStorage quota, still persist metadata without images
    try {
      const slimTicks = state.ticks.map((t) => ({ id: t.id, label: t.label, imageDataUrl: null }));
      localStorage.setItem(
        PROGRESS_STATE_STORAGE_KEY,
        JSON.stringify({ ...state, ticks: slimTicks })
      );
    } catch {
      // ignore storage errors
    }
  }
}

export { DEFAULT_PROGRESS_TICKS };
