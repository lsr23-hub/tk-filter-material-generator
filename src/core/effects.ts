import type { EffectStyleId, KeyboardStyleConfig } from './types.ts';

export interface EffectPresetMeta {
  id: EffectStyleId;
  name: string;
  description: string;
}

export const EFFECT_STYLE_LIST: EffectPresetMeta[] = [
  {
    id: 'enhanced-glow-press',
    name: '增强高光',
    description: '比原图更醒目的加粗发光边框 + 按键表面闪白提亮 + 弹性微弹 + 扩散脉冲光环'
  },
  {
    id: 'glow-ripple',
    name: '强波纹',
    description: '更大范围的外部脉冲光圈与强外发光，适合快节奏卡点视频'
  },
  {
    id: 'minimal-highlight',
    name: '原图微光',
    description: '贴近参考图的克制亮边高光效果，柔和淡出'
  }
];

export interface ActiveEffectVisuals {
  /** Scale multiplier around key center */
  scale: number;
  /** Opacity of the highlight stroke & outer bloom (0..1) */
  glowAlpha: number;
  /** Extra luminous wash over the key face (0..1) */
  faceFlashAlpha: number;
  /** Stroke thickness in 1080p pixels */
  strokeWidth: number;
  /** Shadow blur radius in 1080p pixels */
  shadowBlur: number;
  /** Optional outer expanding pulse ring */
  ringProgress: number | null;
  ringAlpha: number;
}

/**
 * Computes visual parameters for an active key press at normalized progress t in [0, 1].
 */
export function computeKeyEffectVisuals(
  progress: number,
  durationSec: number,
  style: KeyboardStyleConfig
): ActiveEffectVisuals {
  const t = Math.max(0, Math.min(1, progress));
  const elapsedSec = t * durationSec;

  // Fade envelope: instant crisp attack (~0.04s), hold, smooth tail fadeout (~0.11s)
  const attackEnd = Math.min(0.18, 0.045 / Math.max(0.1, durationSec));
  const releaseStart = Math.max(0.55, 1 - 0.12 / Math.max(0.12, durationSec));
  let envelope = 1;
  if (t < attackEnd) {
    envelope = easeOutCubic(t / Math.max(0.001, attackEnd));
  } else if (t > releaseStart) {
    envelope = 1 - easeInOutQuad((t - releaseStart) / Math.max(0.001, 1 - releaseStart));
  }

  // Spring press bounce (compress quickly to 0.89 -> overshoot 1.06 -> settle at 1.0)
  let scale = 1;
  if (style.pressBounce) {
    if (elapsedSec < 0.065) {
      const k = elapsedSec / 0.065;
      scale = 1 - 0.11 * easeOutQuad(k);
    } else if (elapsedSec < 0.18) {
      const k = (elapsedSec - 0.065) / 0.115;
      scale = 0.89 + 0.17 * easeOutCubic(k); // peaks at 1.06
    } else if (elapsedSec < 0.29) {
      const k = (elapsedSec - 0.18) / 0.11;
      scale = 1.06 - 0.06 * easeInOutQuad(k);
    }
  }

  // Effect style multipliers
  let glowBoost = 1.0;
  let flashPeak = 0.34;
  let ringDuration = 0.28;
  let ringEnabled = style.pulseRing;

  if (style.effectStyleId === 'minimal-highlight') {
    glowBoost = 0.55;
    flashPeak = 0.12;
    ringEnabled = false;
  } else if (style.effectStyleId === 'glow-ripple') {
    glowBoost = 1.35;
    flashPeak = 0.42;
    ringDuration = 0.38;
    ringEnabled = true;
  }

  // Flash decays slightly faster than the border glow for punchy impact
  const flashDecay = elapsedSec < 0.16 ? 1 : Math.max(0, 1 - (elapsedSec - 0.16) / Math.max(0.12, durationSec - 0.16));
  const faceFlashAlpha = flashPeak * envelope * (0.45 + 0.55 * flashDecay);

  let ringProgress: number | null = null;
  let ringAlpha = 0;
  if (ringEnabled && elapsedSec <= ringDuration) {
    ringProgress = easeOutCubic(elapsedSec / ringDuration);
    ringAlpha = (1 - ringProgress) * 0.88;
  }

  return {
    scale,
    glowAlpha: Math.min(1, envelope * (0.95 + 0.05 * glowBoost)),
    faceFlashAlpha,
    strokeWidth: style.borderWidth * (style.effectStyleId === 'minimal-highlight' ? 0.78 : 1.0),
    shadowBlur: 26 * style.glowIntensity * glowBoost,
    ringProgress,
    ringAlpha
  };
}

function easeOutQuad(x: number): number {
  return 1 - (1 - x) * (1 - x);
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(x: number): number {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}
