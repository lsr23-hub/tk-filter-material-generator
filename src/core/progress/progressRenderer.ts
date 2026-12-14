import {
  drawCandyCaneStripes,
  drawChristmasOrnament,
  drawFourPointSparkle,
  drawSnowCap,
  drawSnowflake
} from '../christmasDecor.ts';
import { FONT_OPTIONS, FRAME_HEIGHT, FRAME_WIDTH } from '../renderer.ts';
import { getTickPercent } from './progressDsl.ts';
import type {
  ProgressEasingId,
  ProgressEvaluatedState,
  ProgressGeometry,
  ProgressGradientPreset,
  ProgressStyleConfig,
  ProgressTickGeometry,
  ProgressTickItem,
  ProgressTimelineEvent
} from './progressTypes.ts';

export const PROGRESS_GRADIENT_PRESETS: ProgressGradientPreset[] = [
  {
    id: 'heat',
    name: '热力绿黄红',
    startColor: '#22C55E',
    midColor: '#FACC15',
    useMid: true,
    endColor: '#FE2C55'
  },
  {
    id: 'tiktok',
    name: '抖音霓虹',
    startColor: '#25F4EE',
    midColor: '#8B5CF6',
    useMid: true,
    endColor: '#FE2C55'
  },
  {
    id: 'sunset',
    name: '日落粉紫',
    startColor: '#F97316',
    midColor: '#EC4899',
    useMid: true,
    endColor: '#8B5CF6'
  },
  {
    id: 'ocean',
    name: '极光冰蓝',
    startColor: '#25F4EE',
    midColor: '#3B82F6',
    useMid: true,
    endColor: '#6366F1'
  }
];

export const PURE_IMAGE_MIN_SIZE = 72;
export const PURE_IMAGE_MAX_SIZE = 220;
export const PURE_IMAGE_DEFAULT_SIZE = 132;

export const DEFAULT_PROGRESS_STYLE_CONFIG: ProgressStyleConfig = {
  xRatio: 0.56,
  yRatio: 0.53,
  scale: 1.0,
  barHeight: 940,
  tubeWidth: 70,
  borderWidth: 5,
  borderColor: '#FFFFFF',
  tubeBgOpacity: 0.08,
  fillMode: 'solid',
  fillColor: '#FE2C55',
  christmasVariant: 'candy-cane',
  gradientPresetId: 'heat',
  gradientStartColor: '#22C55E',
  gradientMidColor: '#FACC15',
  gradientUseMid: true,
  gradientEndColor: '#FE2C55',
  showBulbHead: true,
  showTicks: true,
  tickLabelMode: 'text-image',
  tickTextColor: '#FFFFFF',
  tickFontSize: 31,
  tickImageSize: 78,
  tickPureImageSize: PURE_IMAGE_DEFAULT_SIZE,
  highlightActiveTick: true,
  endPulse: true,
  showPercentReadout: false,
  easing: 'ease-out',
  entranceFade: false,
  fontFamily: FONT_OPTIONS[0].value
};

// Module-level image cache for synchronous canvas drawing
const tickImageCache = new Map<string, HTMLImageElement>();

export function getCachedTickImage(
  dataUrl: string,
  onLoad?: () => void
): HTMLImageElement | null {
  const existing = tickImageCache.get(dataUrl);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }

  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.onload = () => {
    onLoad?.();
  };
  img.src = dataUrl;
  tickImageCache.set(dataUrl, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export async function preloadProgressTickImages(ticks: ProgressTickItem[]): Promise<void> {
  if (typeof Image === 'undefined') return;
  const tasks = ticks
    .map((t) => t.imageDataUrl)
    .filter((url): url is string => Boolean(url))
    .map(
      (url) =>
        new Promise<void>((resolve) => {
          const cached = tickImageCache.get(url);
          if (cached && cached.complete) {
            resolve();
            return;
          }
          const img = cached ?? new Image();
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          if (!cached) {
            img.src = url;
            tickImageCache.set(url, img);
          }
        })
    );

  await Promise.all(tasks);
}

/**
 * Resizes an uploaded image into a compact transparent PNG data URL (max 320px)
 * so canvas rendering and localStorage persistence stay fast and crisp.
 */
export async function compressUploadedTickImage(file: File, maxSize = 320): Promise<string> {
  const rawUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取该图片文件'));
      el.src = rawUrl;
    });

    const w = img.naturalWidth || maxSize;
    const h = img.naturalHeight || maxSize;
    const scale = Math.min(1, maxSize / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建图片处理画布');

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/png');
    getCachedTickImage(dataUrl);
    return dataUrl;
  } finally {
    URL.revokeObjectURL(rawUrl);
  }
}

export function applyProgressEasing(t: number, easing: ProgressEasingId): number {
  const c = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return c;
    case 'ease-in-out':
      return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
    case 'back-out': {
      const c1 = 1.15;
      const c3 = c1 + 1;
      const val = 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
      return Math.max(0, Math.min(1.04, val));
    }
    case 'ease-out':
    default:
      return 1 - Math.pow(1 - c, 3);
  }
}

export function computeProgressGeometry(
  style: ProgressStyleConfig,
  ticks: ProgressTickItem[],
  canvasWidth = FRAME_WIDTH,
  canvasHeight = FRAME_HEIGHT
): ProgressGeometry {
  const tubeW = style.tubeWidth * style.scale;
  const tubeH = style.barHeight * style.scale;
  const radius = tubeW / 2;

  const centerX = Math.max(
    tubeW / 2 + 180 * style.scale,
    Math.min(canvasWidth - tubeW / 2 - 44, canvasWidth * style.xRatio)
  );
  const centerY = Math.max(
    tubeH / 2 + 44,
    Math.min(canvasHeight - tubeH / 2 - 44, canvasHeight * style.yRatio)
  );

  const tubeX = centerX - tubeW / 2;
  const tubeY = centerY - tubeH / 2;

  const capPad = radius * 0.92;
  const railTopY = tubeY + capPad;
  const railBottomY = tubeY + tubeH - capPad;
  const railSpan = Math.max(20, railBottomY - railTopY);

  const shaftWidth = Math.max(10, tubeW * 0.39);
  const bulbRadius = Math.max(10, tubeW * 0.365);

  const tickLineLen = 58 * style.scale;
  const labelGap = 16 * style.scale;

  const computedTicks: ProgressTickGeometry[] = ticks.map((item, idx) => {
    const pct = getTickPercent(idx, ticks.length);
    const y = railBottomY - (pct / 100) * railSpan;
    const lineEndX = tubeX - 2 * style.scale;
    const lineStartX = lineEndX - tickLineLen;
    return {
      item,
      index: idx,
      percent: pct,
      y,
      lineStartX,
      lineEndX,
      labelAnchorX: lineStartX - labelGap
    };
  });

  return {
    tubeRect: {
      x: tubeX,
      y: tubeY,
      width: tubeW,
      height: tubeH,
      radius
    },
    centerX,
    railTopY,
    railBottomY,
    shaftWidth,
    bulbRadius,
    ticks: computedTicks
  };
}

export function computeProgressStateAtTime(
  events: ProgressTimelineEvent[],
  ticks: ProgressTickItem[],
  timeSec: number,
  style: ProgressStyleConfig
): ProgressEvaluatedState {
  let currentPercent = 0;
  let isMoving = false;
  let lastMoveEndTime: number | null = null;

  for (const ev of events) {
    if (ev.type === 'move') {
      lastMoveEndTime = ev.endTime;
    }

    if (timeSec < ev.startTime) {
      break;
    }

    if (timeSec >= ev.endTime) {
      currentPercent = ev.toPercent;
      continue;
    }

    // Currently inside this event
    if (ev.type === 'move') {
      isMoving = true;
      const t = (timeSec - ev.startTime) / Math.max(0.01, ev.duration);
      const eased = applyProgressEasing(t, style.easing);
      currentPercent = Math.max(
        0,
        Math.min(100, ev.fromPercent + (ev.toPercent - ev.fromPercent) * eased)
      );
    } else {
      currentPercent = ev.fromPercent;
    }
    break;
  }

  let justLandedProgress = 0;
  if (!isMoving && lastMoveEndTime !== null && timeSec >= lastMoveEndTime) {
    const dt = timeSec - lastMoveEndTime;
    if (dt >= 0 && dt <= 0.45) {
      justLandedProgress = dt / 0.45;
    }
  }

  let activeTickIndex: number | null = null;
  if (ticks.length > 0 && currentPercent > 0.5) {
    let bestIdx: number | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    ticks.forEach((_t, idx) => {
      const pct = getTickPercent(idx, ticks.length);
      const dist = Math.abs(currentPercent - pct);
      if (dist <= 9.5 && dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    activeTickIndex = bestIdx;
  }

  return {
    currentPercent,
    isMoving,
    justLandedProgress,
    activeTickIndex
  };
}

export interface RenderProgressFrameOptions {
  backdrop?: 'transparent' | 'green' | 'black';
  totalDuration?: number;
  overridePercent?: number | null;
  onImageLoaded?: () => void;
}

export function renderProgressFrame(
  ctx: CanvasRenderingContext2D,
  style: ProgressStyleConfig,
  ticks: ProgressTickItem[],
  events: ProgressTimelineEvent[],
  timeSec: number,
  opts: RenderProgressFrameOptions = {}
): ProgressGeometry {
  const backdrop = opts.backdrop ?? 'transparent';
  const totalDuration = opts.totalDuration ?? 0;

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

  const geometry = computeProgressGeometry(style, ticks, FRAME_WIDTH, FRAME_HEIGHT);
  const state =
    opts.overridePercent !== undefined && opts.overridePercent !== null
      ? {
          currentPercent: Math.max(0, Math.min(100, opts.overridePercent)),
          isMoving: false,
          justLandedProgress: 0,
          activeTickIndex: null as number | null
        }
      : computeProgressStateAtTime(events, ticks, timeSec, style);

  const { tubeRect, railTopY, railBottomY, shaftWidth, bulbRadius, centerX } = geometry;
  const railSpan = Math.max(10, railBottomY - railTopY);
  const tipY = railBottomY - (state.currentPercent / 100) * railSpan;
  const isChristmas = style.fillMode === 'christmas';
  const christmasVariant = style.christmasVariant ?? 'candy-cane';

  // 1. Subtle dark backing inside the capsule for readability
  if (style.tubeBgOpacity > 0.005) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${style.tubeBgOpacity})`;
    capsulePath(ctx, tubeRect.x, tubeRect.y, tubeRect.width, tubeRect.height, tubeRect.radius);
    ctx.fill();
    ctx.restore();
  }

  // 2. Inner filling shaft + circular bulb head (clipped inside capsule)
  const borderHalf = (style.borderWidth * style.scale) / 2;
  const innerInset = Math.max(2, borderHalf + 1);
  const pulseWave =
    style.endPulse && state.justLandedProgress > 0
      ? Math.sin(state.justLandedProgress * Math.PI)
      : 0;

  if (state.currentPercent > 0.3) {
    ctx.save();
    capsulePath(
      ctx,
      tubeRect.x + innerInset,
      tubeRect.y + innerInset,
      Math.max(4, tubeRect.width - innerInset * 2),
      Math.max(4, tubeRect.height - innerInset * 2),
      Math.max(2, tubeRect.radius - innerInset)
    );
    ctx.clip();

    const fillStyle = createFillBrush(ctx, style, railBottomY, railTopY);

    // Draw shaft from bottom cap up to tipY (or slightly below railBottomY so it rounds nicely)
    const shaftBottom = railBottomY + shaftWidth * 0.45;
    const shaftTop = Math.min(railBottomY, tipY);
    const shaftH = Math.max(shaftWidth, shaftBottom - shaftTop);
    const shaftR = shaftWidth / 2;

    if (isChristmas && christmasVariant === 'candy-cane') {
      ctx.save();
      capsulePath(
        ctx,
        centerX - shaftWidth / 2,
        shaftBottom - shaftH,
        shaftWidth,
        shaftH,
        shaftR
      );
      ctx.clip();
      drawCandyCaneStripes(
        ctx,
        centerX - shaftWidth / 2,
        shaftBottom - shaftH,
        shaftWidth,
        shaftH,
        Math.max(12, shaftWidth * 0.34)
      );
      ctx.restore();
    } else {
      ctx.fillStyle = fillStyle;
      capsulePath(
        ctx,
        centerX - shaftWidth / 2,
        shaftBottom - shaftH,
        shaftWidth,
        shaftH,
        shaftR
      );
      ctx.fill();

      if (isChristmas) {
        ctx.save();
        capsulePath(
          ctx,
          centerX - shaftWidth / 2,
          shaftBottom - shaftH,
          shaftWidth,
          shaftH,
          shaftR
        );
        ctx.clip();
        drawCandyCaneStripes(
          ctx,
          centerX - shaftWidth / 2,
          shaftBottom - shaftH,
          shaftWidth,
          shaftH,
          Math.max(12, shaftWidth * 0.32),
          'rgba(255, 255, 255, 0.16)',
          'rgba(255, 255, 255, 0)'
        );
        ctx.restore();
      }
    }

    if (style.showBulbHead) {
      const headScale = 1 + 0.16 * pulseWave;
      const effectiveBulbR = bulbRadius * headScale;

      if (pulseWave > 0.02) {
        ctx.save();
        ctx.globalAlpha *= 0.38 * (1 - state.justLandedProgress);
        ctx.fillStyle = isChristmas ? '#FDE047' : fillStyle;
        ctx.beginPath();
        ctx.arc(centerX, tipY, bulbRadius * (1 + 0.7 * state.justLandedProgress), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!isChristmas) {
        ctx.beginPath();
        ctx.arc(centerX, tipY, effectiveBulbR, 0, Math.PI * 2);
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // 3. Crisp outer capsule border
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = 10 * style.scale;
  ctx.shadowOffsetY = 2 * style.scale;
  ctx.strokeStyle = style.borderColor;
  ctx.lineWidth = style.borderWidth * style.scale;
  capsulePath(ctx, tubeRect.x, tubeRect.y, tubeRect.width, tubeRect.height, tubeRect.radius);
  ctx.stroke();
  ctx.restore();

  // Christmas snow cap on top of capsule & 3D ornament bauble at the tip
  if (isChristmas) {
    drawSnowCap(
      ctx,
      tubeRect.x - 2 * style.scale,
      tubeRect.y,
      tubeRect.width + 4 * style.scale,
      Math.max(12, tubeRect.width * 0.28),
      tubeRect.radius,
      style.scale
    );

    if (state.currentPercent > 0.3 && style.showBulbHead) {
      const headScale = 1 + 0.16 * pulseWave;
      drawChristmasOrnament(ctx, centerX, tipY, bulbRadius * 1.08 * headScale, style.scale);
    }
  }

  // 4. Left-side tick lines, image thumbnails, and text labels
  if (style.showTicks) {
    const labelMode = style.tickLabelMode ?? 'text-image';
    const tickSpacing =
      geometry.ticks.length > 1
        ? Math.abs(geometry.ticks[1].y - geometry.ticks[0].y)
        : railSpan;

    for (const tick of geometry.ticks) {
      const isActive = style.highlightActiveTick && state.activeTickIndex === tick.index;
      const tickBoost = isActive ? 1.07 : 1.0;

      // Horizontal tick stroke
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
      ctx.shadowBlur = 6 * style.scale;
      ctx.strokeStyle = isChristmas && isActive ? '#FDE047' : style.borderColor;
      ctx.lineWidth = Math.max(2.5, style.borderWidth * 0.9 * style.scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tick.lineStartX, tick.y);
      ctx.lineTo(tick.lineEndX, tick.y);
      ctx.stroke();
      ctx.restore();

      if (isChristmas && isActive) {
        drawSnowflake(
          ctx,
          tick.lineEndX + 2 * style.scale,
          tick.y - 14 * style.scale,
          8.5 * style.scale,
          '#FFFFFF',
          0.95,
          tick.index * 0.3
        );
        drawFourPointSparkle(
          ctx,
          tick.lineStartX - 6 * style.scale,
          tick.y - 12 * style.scale,
          7 * style.scale,
          '#FDE047',
          0.95
        );
      }

      let cursorRightX = tick.labelAnchorX;
      const hasImage = labelMode !== 'text' && Boolean(tick.item.imageDataUrl);
      const hasText = labelMode !== 'image' && tick.item.label.trim().length > 0;

      // Optional uploaded image badge right next to the tick line
      if (hasImage && tick.item.imageDataUrl) {
        const imgEl = getCachedTickImage(tick.item.imageDataUrl, opts.onImageLoaded);
        const clampedPureSize = Math.max(
          PURE_IMAGE_MIN_SIZE,
          Math.min(PURE_IMAGE_MAX_SIZE, style.tickPureImageSize ?? PURE_IMAGE_DEFAULT_SIZE)
        );
        const baseImgSize = labelMode === 'image' ? clampedPureSize : style.tickImageSize;
        const spacingFactor = labelMode === 'image' ? 0.95 : 0.88;
        const maxBox =
          Math.min(
            baseImgSize * style.scale,
            Math.max(52 * style.scale, tickSpacing * spacingFactor)
          ) * tickBoost;

        if (imgEl) {
          const aspect = imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight);
          let drawW = maxBox;
          let drawH = maxBox;
          if (aspect >= 1) {
            drawH = maxBox / aspect;
          } else {
            drawW = maxBox * aspect;
          }
          const drawX = cursorRightX - drawW;
          const drawY = tick.y - drawH / 2;
          const imgR = Math.min(drawW, drawH) * 0.16;

          ctx.save();
          ctx.shadowColor = isActive ? 'rgba(255, 255, 255, 0.45)' : 'rgba(0, 0, 0, 0.48)';
          ctx.shadowBlur = (isActive ? 16 : 10) * style.scale;
          ctx.shadowOffsetY = 2 * style.scale;
          roundedRectPath(ctx, drawX, drawY, drawW, drawH, imgR);
          ctx.clip();
          ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);
          ctx.restore();

          // Subtle crisp border around image thumbnail
          ctx.save();
          ctx.strokeStyle = isActive ? style.borderColor : 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = Math.max(1.5, (isActive ? 3.2 : 2) * style.scale);
          roundedRectPath(ctx, drawX, drawY, drawW, drawH, imgR);
          ctx.stroke();
          ctx.restore();

          cursorRightX = drawX - 14 * style.scale;
        }
      }

      // Optional text label (right-aligned)
      if (hasText) {
        const fontSize = Math.round(style.tickFontSize * style.scale * tickBoost);
        const textStr = tick.item.label.trim();
        ctx.save();
        ctx.font = `800 ${fontSize}px ${style.fontFamily}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        const maxAllowedW = Math.max(80, cursorRightX - 24);
        const measured = ctx.measureText(textStr).width;
        if (measured > maxAllowedW) {
          const fitted = Math.max(16, Math.floor((fontSize * maxAllowedW) / measured));
          ctx.font = `800 ${fitted}px ${style.fontFamily}`;
        }

        ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.lineWidth = Math.max(2, 3 * style.scale);
        ctx.lineJoin = 'round';
        ctx.strokeText(textStr, cursorRightX, tick.y);

        ctx.shadowColor = isActive ? 'rgba(255, 255, 255, 0.5)' : 'rgba(0, 0, 0, 0.62)';
        ctx.shadowBlur = (isActive ? 14 : 8) * style.scale;
        ctx.shadowOffsetY = 2 * style.scale;
        ctx.fillStyle = style.tickTextColor;
        ctx.fillText(textStr, cursorRightX, tick.y);
        ctx.restore();
      }
    }
  }

  // 5. Optional % numeric readout next to the tip
  if (style.showPercentReadout) {
    const pctText = `${Math.round(state.currentPercent)}%`;
    const fontSize = Math.round(32 * style.scale);
    const textX = tubeRect.x + tubeRect.width + 18 * style.scale;
    const textY = Math.max(tubeRect.y + fontSize * 0.6, Math.min(tubeRect.y + tubeRect.height - fontSize * 0.6, tipY));

    ctx.save();
    ctx.font = `900 ${fontSize}px ${style.fontFamily}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = Math.max(2.5, 3.5 * style.scale);
    ctx.lineJoin = 'round';
    ctx.strokeText(pctText, textX, textY);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 10 * style.scale;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(pctText, textX, textY);
    ctx.restore();
  }

  ctx.restore();
  return geometry;
}

function createFillBrush(
  ctx: CanvasRenderingContext2D,
  style: ProgressStyleConfig,
  railBottomY: number,
  railTopY: number
): string | CanvasGradient {
  if (style.fillMode === 'christmas') {
    const grad = ctx.createLinearGradient(0, railBottomY, 0, railTopY);
    grad.addColorStop(0, '#15803D');
    grad.addColorStop(0.5, '#FACC15');
    grad.addColorStop(1, '#DC2626');
    return grad;
  }
  if (style.fillMode !== 'gradient') {
    return style.fillColor;
  }
  const grad = ctx.createLinearGradient(0, railBottomY, 0, railTopY);
  grad.addColorStop(0, style.gradientStartColor);
  if (style.gradientUseMid) {
    grad.addColorStop(0.5, style.gradientMidColor);
  }
  grad.addColorStop(1, style.gradientEndColor);
  return grad;
}

function capsulePath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  roundedRectPath(ctx, x, y, w, h, Math.min(r, w / 2, h / 2));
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
