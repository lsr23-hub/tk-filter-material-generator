export type ProgressSpeedPreset = 'slow' | 'medium' | 'fast';

export type ProgressEasingId = 'ease-out' | 'ease-in-out' | 'linear' | 'back-out';

export type ProgressFillMode = 'solid' | 'gradient' | 'christmas';

export type ProgressChristmasVariant = 'candy-cane' | 'festive-gradient';

export type ProgressTickLabelMode = 'text' | 'text-image' | 'image';

export type ProgressSfxPresetId = 'tick-climb' | 'rise-sweep' | 'mech-meter';

export interface ProgressSfxConfig {
  enabled: boolean;
  presetId: ProgressSfxPresetId;
  /** Volume 0..1 */
  volume: number;
}

export interface ProgressTickItem {
  id: string;
  label: string;
  imageDataUrl?: string | null;
}

export interface ProgressTimelineEvent {
  id: string;
  type: 'move' | 'pause';
  fromPercent: number;
  toPercent: number;
  startTime: number;
  duration: number;
  endTime: number;
  rawToken: string;
}

export interface ProgressDslError {
  token: string;
  index: number;
  message: string;
}

export interface ProgressDslParseResult {
  events: ProgressTimelineEvent[];
  moveEvents: ProgressTimelineEvent[];
  totalDuration: number;
  finalPercent: number;
  errors: ProgressDslError[];
  normalizedText: string;
}

export interface ProgressGradientPreset {
  id: string;
  name: string;
  startColor: string;
  midColor: string;
  useMid: boolean;
  endColor: string;
}

export interface ProgressStyleConfig {
  /** Horizontal center of the progress bar tube in 0..1 normalized frame width */
  xRatio: number;
  /** Vertical center of the progress bar tube in 0..1 normalized frame height */
  yRatio: number;
  /** Overall scale (0.65..1.2) */
  scale: number;
  /** Tube height in 1080p pixels (520..1280) */
  barHeight: number;
  /** Tube width in 1080p pixels (44..110) */
  tubeWidth: number;
  /** Outer capsule stroke width in 1080p pixels (2..10) */
  borderWidth: number;
  borderColor: string;
  /** Inner capsule subtle dark backing opacity (0..0.65) */
  tubeBgOpacity: number;
  fillMode: ProgressFillMode;
  fillColor: string;
  christmasVariant?: ProgressChristmasVariant;
  gradientPresetId: string;
  gradientStartColor: string;
  gradientMidColor: string;
  gradientUseMid: boolean;
  gradientEndColor: string;
  /** Circular bulb head at the top of the filling bar */
  showBulbHead: boolean;
  /** Left-side ticks and labels (text and/or images) */
  showTicks: boolean;
  tickLabelMode: ProgressTickLabelMode;
  tickTextColor: string;
  tickFontSize: number;
  tickImageSize: number;
  /** Image size when in pure-image mode (clamped 72..168px) */
  tickPureImageSize: number;
  /** Subtle highlight & scale boost when bar passes/lands near a tick */
  highlightActiveTick: boolean;
  /** Subtle pulse/bounce when arriving at final target */
  endPulse: boolean;
  /** Optional numeric % badge near the tip */
  showPercentReadout: boolean;
  easing: ProgressEasingId;
  /** Subtle overall fade in/out at start/end of video */
  entranceFade: boolean;
  fontFamily: string;
}

export interface ProgressTickGeometry {
  item: ProgressTickItem;
  index: number;
  percent: number;
  y: number;
  lineStartX: number;
  lineEndX: number;
  labelAnchorX: number;
}

export interface ProgressGeometry {
  tubeRect: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  };
  centerX: number;
  railTopY: number;
  railBottomY: number;
  shaftWidth: number;
  bulbRadius: number;
  ticks: ProgressTickGeometry[];
}

export interface ProgressEvaluatedState {
  currentPercent: number;
  isMoving: boolean;
  /** 0..1 pulse timer right after final move settles; 0 when idle */
  justLandedProgress: number;
  activeTickIndex: number | null;
}

export interface ProgressPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  style: ProgressStyleConfig;
  sfx?: ProgressSfxConfig;
  sequenceText?: string;
}
