import { drawFourPointSparkle, drawSnowCap, drawSnowflake } from './christmasDecor.ts';
import { computeKeyEffectVisuals } from './effects.ts';
import { QWERTY_TIKTOK_26 } from './layouts.ts';
import { KEYBOARD_THEMES } from './themes.ts';
import type {
  ComputedKeyboardGeometry,
  ComputedKeyRect,
  ExportFormat,
  KeyboardLayout,
  KeyboardStyleConfig,
  ManualKeyEffectState,
  TimelineEvent
} from './types.ts';

export const FRAME_WIDTH = 1080;
export const FRAME_HEIGHT = 1920;
export const FRAME_FPS = 30;

export const FONT_OPTIONS = [
  { label: '粗黑体（默认）', value: '"Arial Black", "PingFang SC", "Microsoft YaHei UI", "Segoe UI", sans-serif' },
  { label: '圆润无衬线', value: '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif' },
  { label: '几何无衬线', value: '"Montserrat", "Trebuchet MS", "Microsoft YaHei", sans-serif' },
  { label: '等宽字体', value: '"Consolas", "Cascadia Mono", "Microsoft YaHei", monospace' }
];

export const DEFAULT_STYLE_CONFIG: KeyboardStyleConfig = {
  themeId: 'tiktok-dark-glow',
  effectStyleId: 'enhanced-glow-press',
  yRatio: 0.765,
  scale: 1.0,
  sideMargin: 46,
  keyOpacity: 0.80,
  cornerRadius: 15,
  highlightColor: '#FFFDF0',
  borderWidth: 5,
  glowIntensity: 1.25,
  pressBounce: true,
  pulseRing: true,
  entranceFade: false,
  showInputBox: true,
  fontFamily: FONT_OPTIONS[0].value,
  fontWeight: 800,
  fontScale: 1.0
};

export interface RenderFrameOptions {
  layout?: KeyboardLayout;
  /** Background mode: 'transparent' clears alpha=0; 'green' fills #00FF00; 'black' fills #000000 */
  backdrop?: 'transparent' | 'green' | 'black';
  /** Total timeline duration used for optional entrance/exit fade */
  totalDuration?: number;
  /** Optional animated key highlight override for live UI click / recording / style audition */
  manualKeyEffect?: ManualKeyEffectState | null;
  /** Optional text override for the input box (used during idle clicks / live recording) */
  overrideInputText?: string | null;
}

/**
 * Computes the text displayed in the input box at a given timeline timestamp.
 * - Letters A-Z append to the buffer
 * - BACK deletes the last character
 * - OK clears all characters
 */
export function computeInputTextAtTime(events: TimelineEvent[], timeSec: number): string {
  const chars: string[] = [];
  for (const ev of events) {
    if (ev.type !== 'key') continue;
    if (ev.startTime > timeSec + 1e-6) break;
    if (ev.keyId === 'BACK') {
      chars.pop();
    } else if (ev.keyId === 'OK') {
      chars.length = 0;
    } else if (ev.keyId) {
      chars.push(ev.keyId);
    }
  }
  return chars.join('');
}

/**
 * Computes exact pixel geometry of every key in 1080x1920 logical coordinates.
 */
export function computeKeyboardGeometry(
  style: KeyboardStyleConfig,
  layout: KeyboardLayout = QWERTY_TIKTOK_26,
  canvasWidth = FRAME_WIDTH,
  canvasHeight = FRAME_HEIGHT
): ComputedKeyboardGeometry {
  const usableWidth = Math.max(320, (canvasWidth - style.sideMargin * 2) * style.scale);
  const totalUnitFactor = layout.referenceUnits + (layout.referenceUnits - 1) * layout.gapRatio;
  const unitWidth = usableWidth / totalUnitFactor;
  const gap = unitWidth * layout.gapRatio;
  const rowGap = unitWidth * layout.rowGapRatio;
  const keyHeight = unitWidth * layout.keyHeightRatio;

  const rowCount = layout.rows.length;
  const totalHeight = rowCount * keyHeight + (rowCount - 1) * rowGap;
  const leftEdge = (canvasWidth - usableWidth) / 2;
  const centerY = canvasHeight * style.yRatio;

  const boxHeight = style.showInputBox ? keyHeight * 0.92 : 0;
  const boxGap = style.showInputBox ? rowGap * 1.35 : 0;
  const minTopEdge = style.showInputBox ? 44 + boxHeight + boxGap : 40;
  const topEdge = Math.max(minTopEdge, Math.min(canvasHeight - totalHeight - 40, centerY - totalHeight / 2));

  const boxWidth = usableWidth * 0.58;
  const boxX = leftEdge + (usableWidth - boxWidth) / 2;
  const inputBox = style.showInputBox
    ? {
        x: boxX,
        y: topEdge - boxGap - boxHeight,
        width: boxWidth,
        height: boxHeight
      }
    : null;

  const keys: ComputedKeyRect[] = [];

  layout.rows.forEach((row, rowIndex) => {
    const rowY = topEdge + rowIndex * (keyHeight + rowGap);
    const keyWidths = row.keys.map((k) => k.widthUnits * unitWidth);
    const sumKeysWidth = keyWidths.reduce((a, b) => a + b, 0);
    const totalRowWidth = sumKeysWidth + Math.max(0, row.keys.length - 1) * gap;

    let cursorX = leftEdge;
    if (row.align === 'center') {
      cursorX = leftEdge + (usableWidth - totalRowWidth) / 2;
    }

    // For 'justify', distribute any tiny floating rounding delta cleanly across gaps
    let effectiveGap = gap;
    if (row.align === 'justify' && row.keys.length > 1) {
      effectiveGap = (usableWidth - sumKeysWidth) / (row.keys.length - 1);
    }

    row.keys.forEach((def, idx) => {
      const w = keyWidths[idx];
      keys.push({
        def,
        rowIndex,
        colIndex: idx,
        x: cursorX,
        y: rowY,
        width: w,
        height: keyHeight
      });
      cursorX += w + effectiveGap;
    });
  });

  const boundsY = inputBox ? inputBox.y : topEdge;
  const boundsHeight = inputBox ? totalHeight + boxHeight + boxGap : totalHeight;

  return {
    keys,
    inputBox,
    bounds: {
      x: leftEdge,
      y: boundsY,
      width: usableWidth,
      height: boundsHeight
    },
    unitWidth,
    keyHeight,
    cornerRadius: Math.min(style.cornerRadius * style.scale, keyHeight * 0.45)
  };
}

/**
 * Hit-tests a logical (1080x1920) coordinate against the keyboard keys.
 */
export function hitTestKey(
  logicalX: number,
  logicalY: number,
  geometry: ComputedKeyboardGeometry
): ComputedKeyRect | null {
  for (const key of geometry.keys) {
    if (
      logicalX >= key.x &&
      logicalX <= key.x + key.width &&
      logicalY >= key.y &&
      logicalY <= key.y + key.height
    ) {
      return key;
    }
  }
  return null;
}

export function formatToBackdrop(format: ExportFormat): 'transparent' | 'green' | 'black' {
  if (format === 'mp4-green') return 'green';
  if (format === 'mp4-black') return 'black';
  return 'transparent';
}

/**
 * Pure deterministic frame renderer for both live preview and offline video export.
 */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  style: KeyboardStyleConfig,
  events: TimelineEvent[],
  timeSec: number,
  opts: RenderFrameOptions = {}
): ComputedKeyboardGeometry {
  const layout = opts.layout ?? QWERTY_TIKTOK_26;
  const backdrop = opts.backdrop ?? 'transparent';
  const totalDuration = opts.totalDuration ?? 0;

  // 1. Clear or fill background
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (backdrop === 'transparent') {
    ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  } else if (backdrop === 'green') {
    ctx.fillStyle = '#00FF00';
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  } else {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  }

  // 2. Optional entrance/exit global opacity
  let globalAlpha = 1;
  if (style.entranceFade && totalDuration > 0.4) {
    const fadeSec = Math.min(0.25, totalDuration * 0.15);
    if (timeSec < fadeSec) {
      globalAlpha = Math.max(0, timeSec / fadeSec);
    } else if (timeSec > totalDuration - fadeSec) {
      globalAlpha = Math.max(0, (totalDuration - timeSec) / fadeSec);
    }
  }
  ctx.globalAlpha = globalAlpha;

  const geometry = computeKeyboardGeometry(style, layout, FRAME_WIDTH, FRAME_HEIGHT);
  const theme = KEYBOARD_THEMES[style.themeId] ?? KEYBOARD_THEMES['tiktok-dark-glow'];

  // Find active key event at timeSec or animated manualKeyEffect
  const activeEvent = events.find(
    (ev) => ev.type === 'key' && timeSec >= ev.startTime && timeSec < ev.endTime
  );

  // Draw inactive keys first, then draw active key on top so glow/bounce overlaps neighbors cleanly
  const inactiveKeys: ComputedKeyRect[] = [];
  const activePairs: Array<{ rect: ComputedKeyRect; progress: number; duration: number }> = [];

  for (const rect of geometry.keys) {
    if (opts.manualKeyEffect) {
      if (opts.manualKeyEffect.keyId === rect.def.id) {
        activePairs.push({
          rect,
          progress: opts.manualKeyEffect.progress,
          duration: opts.manualKeyEffect.duration
        });
      } else {
        inactiveKeys.push(rect);
      }
    } else if (activeEvent && activeEvent.keyId === rect.def.id) {
      const progress = (timeSec - activeEvent.startTime) / Math.max(0.01, activeEvent.duration);
      activePairs.push({ rect, progress, duration: activeEvent.duration });
    } else {
      inactiveKeys.push(rect);
    }
  }

  for (const rect of inactiveKeys) {
    drawSingleKey(ctx, rect, geometry, style, theme, null);
  }

  for (const pair of activePairs) {
    drawSingleKey(ctx, pair.rect, geometry, style, theme, {
      progress: pair.progress,
      duration: pair.duration
    });
  }

  if (style.showInputBox && geometry.inputBox) {
    const displayText =
      opts.overrideInputText !== undefined && opts.overrideInputText !== null
        ? opts.overrideInputText
        : computeInputTextAtTime(events, timeSec);
    drawInputBox(
      ctx,
      geometry.inputBox,
      style,
      displayText,
      activePairs.length > 0
    );
  }

  ctx.restore();
  return geometry;
}

/**
 * Minimal floating underline input zone (Scheme A):
 * No heavy box, no border, no caret — just a feathered glowing baseline and centered floating text.
 */
function drawInputBox(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; width: number; height: number },
  style: KeyboardStyleConfig,
  text: string,
  hasActiveKey: boolean
): void {
  const cx = box.x + box.width / 2;
  const lineY = box.y + box.height - 6 * style.scale;
  const textY = lineY - box.height * 0.42;

  ctx.save();

  // 1. Sleek feathered horizontal underline
  ctx.save();
  const lineGrad = ctx.createLinearGradient(box.x, lineY, box.x + box.width, lineY);
  if (hasActiveKey) {
    lineGrad.addColorStop(0, hexToRgba(style.highlightColor, 0.38));
    lineGrad.addColorStop(0.5, hexToRgba(style.highlightColor, 1));
    lineGrad.addColorStop(1, hexToRgba(style.highlightColor, 0.38));
    ctx.shadowColor = style.highlightColor;
    ctx.shadowBlur = Math.max(8, 12 * style.glowIntensity);
  } else {
    lineGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    lineGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.85)');
    lineGrad.addColorStop(1, 'rgba(255, 255, 255, 0.22)');
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 8 * style.scale;
    ctx.shadowOffsetY = 2 * style.scale;
  }
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = (hasActiveKey ? 4.0 : 3.5) * style.scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(box.x, lineY);
  ctx.lineTo(box.x + box.width, lineY);
  ctx.stroke();
  ctx.restore();

  if (style.themeId === 'christmas-festive') {
    const endColor = hasActiveKey ? style.highlightColor : '#FFFFFF';
    const endR = (hasActiveKey ? 10 : 8) * style.scale;
    ctx.save();
    ctx.shadowColor = hasActiveKey ? style.highlightColor : 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = (hasActiveKey ? 6 : 4) * style.scale;
    drawSnowflake(ctx, box.x - 14 * style.scale, lineY, endR, endColor, 0.95, 0.2);
    drawSnowflake(ctx, box.x + box.width + 14 * style.scale, lineY, endR, endColor, 0.95, -0.2);
    ctx.restore();
  }

  // 2. Centered floating letters with soft dark shadow + faint halo for bright-background legibility
  if (text.length > 0) {
    let fontSize = Math.round(box.height * 0.62 * style.fontScale);
    const maxTextWidth = Math.max(80, box.width - 28 * style.scale);
    ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;

    const measuredWidth = ctx.measureText(text).width;
    if (measuredWidth > maxTextWidth) {
      fontSize = Math.max(18, Math.floor((fontSize * maxTextWidth) / measuredWidth));
      ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Thin dark halo stroke so white letters stay crisp on bright video clips
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.lineWidth = Math.max(2, 2.5 * style.scale);
    ctx.lineJoin = 'round';
    ctx.strokeText(text, cx, textY);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
    ctx.shadowBlur = 12 * style.scale;
    ctx.shadowOffsetY = 3 * style.scale;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, cx, textY);
    ctx.restore();
  }

  ctx.restore();
}

function drawSingleKey(
  ctx: CanvasRenderingContext2D,
  rect: ComputedKeyRect,
  geometry: ComputedKeyboardGeometry,
  style: KeyboardStyleConfig,
  theme: (typeof KEYBOARD_THEMES)[keyof typeof KEYBOARD_THEMES],
  active: { progress: number; duration: number } | null
): void {
  const visuals = active
    ? computeKeyEffectVisuals(active.progress, active.duration, style)
    : null;

  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const radius = geometry.cornerRadius;

  // Expanding outer pulse ring (drawn outside the key scale transform so it radiates outward)
  if (visuals && visuals.ringProgress !== null && visuals.ringAlpha > 0.01) {
    const expand = visuals.ringProgress * 22 * style.scale;
    const rx = rect.x - expand;
    const ry = rect.y - expand;
    const rw = rect.width + expand * 2;
    const rh = rect.height + expand * 2;
    const rr = radius + expand * 0.45;

    ctx.save();
    ctx.globalAlpha *= visuals.ringAlpha;
    ctx.strokeStyle = style.highlightColor;
    ctx.lineWidth = Math.max(2, visuals.strokeWidth * 0.65 * (1 - visuals.ringProgress * 0.45));
    ctx.shadowColor = style.highlightColor;
    ctx.shadowBlur = visuals.shadowBlur * 0.7;
    roundedRectPath(ctx, rx, ry, rw, rh, rr);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  if (visuals && visuals.scale !== 1) {
    ctx.translate(cx, cy);
    ctx.scale(visuals.scale, visuals.scale);
    ctx.translate(-cx, -cy);
  }

  // Key background fill
  let fillRgb = theme.keyFillRgb;
  if (theme.festiveChristmas) {
    if (rect.def.kind === 'ok' && theme.okKeyFillRgb) {
      fillRgb = theme.okKeyFillRgb;
    } else if (theme.alternateKeyFillRgb && (rect.rowIndex + (rect.colIndex ?? 0)) % 2 === 1) {
      fillRgb = theme.alternateKeyFillRgb;
    }
  }
  const [r, g, b] = fillRgb;
  const fillAlpha = active
    ? Math.min(0.96, style.keyOpacity + 0.08)
    : style.keyOpacity;

  // Subtle drop shadow for floating depth
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
  ctx.shadowBlur = 12 * style.scale;
  ctx.shadowOffsetY = 4 * style.scale;
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${fillAlpha})`;
  roundedRectPath(ctx, rect.x, rect.y, rect.width, rect.height, radius);
  ctx.fill();
  ctx.restore();

  // Subtle top bevel sheen on every key for glass-like depth
  if (theme.keyTopHighlightAlpha > 0) {
    ctx.save();
    const grad = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.height);
    grad.addColorStop(0, `rgba(255, 255, 255, ${theme.keyTopHighlightAlpha})`);
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    roundedRectPath(ctx, rect.x, rect.y, rect.width, rect.height, radius);
    ctx.fill();
    ctx.restore();
  }

  // Faint idle rim
  if (!visuals && theme.keySubtleBorderAlpha > 0) {
    ctx.save();
    ctx.strokeStyle = theme.festiveChristmas
      ? `rgba(253, 224, 71, ${theme.keySubtleBorderAlpha})`
      : `rgba(255, 255, 255, ${theme.keySubtleBorderAlpha})`;
    ctx.lineWidth = theme.festiveChristmas ? 1.8 : 1.5;
    roundedRectPath(ctx, rect.x + 0.75, rect.y + 0.75, rect.width - 1.5, rect.height - 1.5, Math.max(2, radius - 0.75));
    ctx.stroke();
    ctx.restore();
  }

  // Festive snow cap along the top edge of each key
  if (theme.festiveChristmas) {
    drawSnowCap(ctx, rect.x, rect.y, rect.width, Math.max(8, rect.height * 0.17), radius, style.scale);
  }

  // Active key face luminous wash + radial center bloom
  if (visuals && visuals.faceFlashAlpha > 0.005) {
    ctx.save();
    roundedRectPath(ctx, rect.x, rect.y, rect.width, rect.height, radius);
    ctx.clip();

    const radial = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rect.width, rect.height) * 0.72);
    radial.addColorStop(0, hexToRgba(style.highlightColor, visuals.faceFlashAlpha));
    radial.addColorStop(1, hexToRgba(style.highlightColor, visuals.faceFlashAlpha * 0.25));
    ctx.fillStyle = radial;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  }

  // Key label or custom vector Backspace icon
  ctx.save();
  if (visuals && style.glowIntensity > 0) {
    ctx.shadowColor = style.highlightColor;
    ctx.shadowBlur = 10 * style.glowIntensity;
  }
  if (rect.def.kind === 'backspace') {
    drawBackspaceIcon(ctx, cx, cy, rect.height, theme.textColor);
  } else {
    const baseSize = rect.def.kind === 'ok' ? rect.height * 0.43 : rect.height * 0.50;
    const fontSize = Math.round(baseSize * style.fontScale);
    ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
    ctx.fillStyle = theme.textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Slight vertical optical centering (+1.5px) for uppercase sans-serif glyphs
    ctx.fillText(rect.def.label, cx, cy + fontSize * 0.04);
  }
  ctx.restore();

  // Active highlight border: double-pass outer bloom + crisp bright inner border
  if (visuals && visuals.glowAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= visuals.glowAlpha;
    const inset = visuals.strokeWidth * 0.35;
    const bx = rect.x + inset;
    const by = rect.y + inset;
    const bw = rect.width - inset * 2;
    const bh = rect.height - inset * 2;
    const br = Math.max(4, radius - inset * 0.5);

    // Pass 1: Wide soft bloom
    if (visuals.shadowBlur > 0) {
      ctx.save();
      ctx.strokeStyle = style.highlightColor;
      ctx.lineWidth = visuals.strokeWidth * 1.15;
      ctx.shadowColor = style.highlightColor;
      ctx.shadowBlur = visuals.shadowBlur * 1.35;
      roundedRectPath(ctx, bx, by, bw, bh, br);
      ctx.stroke();
      ctx.restore();
    }

    // Pass 2: Sharp bright core border
    ctx.strokeStyle = style.highlightColor;
    ctx.lineWidth = visuals.strokeWidth;
    ctx.shadowColor = style.highlightColor;
    ctx.shadowBlur = visuals.shadowBlur * 0.45;
    roundedRectPath(ctx, bx, by, bw, bh, br);
    ctx.stroke();
    ctx.restore();
  }

  // Festive snowflake & sparkle burst on active key press
  if (theme.festiveChristmas && active && visuals && visuals.glowAlpha > 0.02) {
    const burstT = Math.min(1, active.progress * 1.15);
    const burstFade = Math.sin(Math.min(1, burstT) * Math.PI);
    const spread = (8 + 26 * burstT) * style.scale;
    const particles: Array<{
      kind: 'flake' | 'sparkle';
      px: number;
      py: number;
      size: number;
      rot: number;
    }> = [
      { kind: 'flake', px: rect.x - spread * 0.45, py: rect.y - spread * 0.55, size: 11 * style.scale, rot: burstT * 0.8 },
      { kind: 'sparkle', px: rect.x + rect.width + spread * 0.5, py: rect.y - spread * 0.4, size: 10 * style.scale, rot: 0 },
      { kind: 'sparkle', px: rect.x - spread * 0.4, py: rect.y + rect.height + spread * 0.45, size: 9 * style.scale, rot: 0 },
      { kind: 'flake', px: rect.x + rect.width + spread * 0.45, py: rect.y + rect.height + spread * 0.5, size: 10 * style.scale, rot: -burstT * 0.9 }
    ];

    ctx.save();
    ctx.shadowColor = style.highlightColor;
    ctx.shadowBlur = 8 * style.scale;
    for (const pt of particles) {
      if (pt.kind === 'flake') {
        drawSnowflake(ctx, pt.px, pt.py, pt.size, '#FFFFFF', burstFade * 0.95, pt.rot);
      } else {
        drawFourPointSparkle(ctx, pt.px, pt.py, pt.size, style.highlightColor, burstFade);
      }
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws the exact reference-style Backspace icon: solid white left-pointing tag with a dark cutout `×`.
 * Avoids Unicode `⌫` glyph variance across Windows fonts.
 */
function drawBackspaceIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  keyHeight: number,
  fillColor: string
): void {
  const iconW = keyHeight * 0.56;
  const iconH = keyHeight * 0.38;
  const tipW = iconW * 0.30;
  const left = cx - iconW / 2;
  const right = cx + iconW / 2;
  const top = cy - iconH / 2;
  const bottom = cy + iconH / 2;
  const r = Math.max(2.5, iconH * 0.16);

  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.moveTo(left, cy);
  ctx.lineTo(left + tipW, top);
  ctx.lineTo(right - r, top);
  ctx.quadraticCurveTo(right, top, right, top + r);
  ctx.lineTo(right, bottom - r);
  ctx.quadraticCurveTo(right, bottom, right - r, bottom);
  ctx.lineTo(left + tipW, bottom);
  ctx.closePath();
  ctx.fill();

  // Cutout '×' inside the right rectangular body using destination-out only inside a temporary layer?
  // Wait: destination-out would punch through the key background too! Instead draw crisp dark stroke matching key tone.
  const xCenter = left + tipW + (iconW - tipW) * 0.46;
  const xRadius = iconH * 0.21;
  ctx.strokeStyle = '#14151B';
  ctx.lineWidth = Math.max(2.6, keyHeight * 0.052);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(xCenter - xRadius, cy - xRadius);
  ctx.lineTo(xCenter + xRadius, cy + xRadius);
  ctx.moveTo(xCenter + xRadius, cy - xRadius);
  ctx.lineTo(xCenter - xRadius, cy + xRadius);
  ctx.stroke();
  ctx.restore();
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const normalized = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, 'F').slice(0, 6);
  const num = Number.parseInt(normalized, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}
