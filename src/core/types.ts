export type LetterKey =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M'
  | 'N' | 'O' | 'P' | 'Q' | 'R' | 'S' | 'T' | 'U' | 'V' | 'W' | 'X' | 'Y' | 'Z';

export type KeyId = LetterKey | 'BACK' | 'OK';

export type KeyKind = 'letter' | 'backspace' | 'ok';

export interface KeyDef {
  id: KeyId;
  label: string;
  kind: KeyKind;
  /** Width in unit key widths (1.0 = standard letter key width) */
  widthUnits: number;
}

export interface KeyboardRowDef {
  keys: KeyDef[];
  /** Horizontal alignment of the row inside total keyboard width */
  align: 'left' | 'center' | 'justify';
}

export interface KeyboardLayout {
  id: string;
  name: string;
  rows: KeyboardRowDef[];
  /** Reference unit count for full-width row (Row 1 = 10 keys + 9 gaps) */
  referenceUnits: number;
  /** Gap ratio relative to 1u key width */
  gapRatio: number;
  /** Row gap ratio relative to 1u key width */
  rowGapRatio: number;
  /** Key height ratio relative to 1u key width */
  keyHeightRatio: number;
}

export interface TimelineEvent {
  id: string;
  type: 'key' | 'pause';
  keyId?: KeyId;
  startTime: number;
  duration: number;
  endTime: number;
  rawToken: string;
}

export interface DslError {
  token: string;
  index: number;
  message: string;
}

export interface DslParseResult {
  events: TimelineEvent[];
  keyEvents: TimelineEvent[];
  totalDuration: number;
  errors: DslError[];
  normalizedText: string;
}

export type ThemeId = 'tiktok-dark-glow' | 'frost-glass' | 'neon-cyber' | 'christmas-festive';

export type EffectStyleId = 'enhanced-glow-press' | 'minimal-highlight' | 'glow-ripple';

export interface KeyboardStyleConfig {
  themeId: ThemeId;
  effectStyleId: EffectStyleId;
  /** Vertical center position of keyboard in 0..1 normalized frame height */
  yRatio: number;
  /** Horizontal scale around center (0.6..1.15) */
  scale: number;
  /** Side margin in 1080p pixels (20..120) */
  sideMargin: number;
  /** Key background opacity (0.2..1.0) */
  keyOpacity: number;
  /** Key corner radius in 1080p pixels (6..32) */
  cornerRadius: number;
  /** Highlight stroke & glow color hex */
  highlightColor: string;
  /** Highlight border thickness in 1080p pixels (2..12) */
  borderWidth: number;
  /** Glow bloom intensity (0..2.0) */
  glowIntensity: number;
  /** Press-down spring overshoot bounce */
  pressBounce: boolean;
  /** Expanding outer pulse ring on tap */
  pulseRing: boolean;
  /** Subtle overall fade in/out at start/end of video */
  entranceFade: boolean;
  /** Optional text input box above the keyboard */
  showInputBox: boolean;
  /** Font family for key labels */
  fontFamily: string;
  /** Font weight */
  fontWeight: number;
  /** Font size multiplier relative to default */
  fontScale: number;
}

export type SfxPresetId = 'bubble' | 'mechanical' | 'soft-tap';

export interface SfxConfig {
  enabled: boolean;
  presetId: SfxPresetId;
  /** Volume 0..1 */
  volume: number;
}

export type ExportFormat = 'mov-alpha' | 'mp4-green' | 'mp4-black';

export interface ExportOptions {
  format: ExportFormat;
  filename: string;
}

export type PreviewBackdrop = 'checker' | 'green' | 'black' | 'underlay';

export interface ManualKeyEffectState {
  keyId: KeyId;
  progress: number;
  duration: number;
}

export interface ManualTriggerEvent {
  keyId: KeyId;
  startedAt: number;
  duration: number;
  nonce: number;
}

export interface SceneConfig {
  width: 1080;
  height: 1920;
  fps: 30;
  style: KeyboardStyleConfig;
  sfx: SfxConfig;
}

export interface UserPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  style: KeyboardStyleConfig;
  sfx?: SfxConfig;
  sequenceText?: string;
}

export interface ComputedKeyRect {
  def: KeyDef;
  rowIndex: number;
  colIndex?: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ComputedKeyboardGeometry {
  keys: ComputedKeyRect[];
  inputBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  unitWidth: number;
  keyHeight: number;
  cornerRadius: number;
}
