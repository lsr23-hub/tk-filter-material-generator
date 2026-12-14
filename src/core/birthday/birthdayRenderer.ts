import {
  drawFourPointSparkle,
  drawHollyCluster,
  drawSantaHat,
  drawSnowCap
} from '../christmasDecor.ts';
import { FONT_OPTIONS, FRAME_HEIGHT, FRAME_WIDTH } from '../renderer.ts';
import { applyBirthdayAction, formatFieldValue, getVisibleFields } from './birthdayDsl.ts';
import type {
  BirthdayActionId,
  BirthdayActiveStepState,
  BirthdayColorTheme,
  BirthdayColumnGeometry,
  BirthdayEvaluatedState,
  BirthdayField,
  BirthdayGeometry,
  BirthdayHitResult,
  BirthdayManualTrigger,
  BirthdayStyleConfig,
  BirthdayTimelineEvent,
  DateValue
} from './birthdayTypes.ts';

export const BIRTHDAY_COLOR_THEMES: BirthdayColorTheme[] = [
  {
    id: 'coral-classic',
    name: '经典珊瑚红',
    accentColor: '#E55B4D',
    barBgColor: '#FFFFFF',
    textColor: '#111111',
    symbolColor: '#FFFFFF'
  },
  {
    id: 'tiktok-pink',
    name: 'TikTok 玫红',
    accentColor: '#FE2C55',
    barBgColor: '#FFFFFF',
    textColor: '#111111',
    symbolColor: '#FFFFFF'
  },
  {
    id: 'mint-pop',
    name: '薄荷青',
    accentColor: '#14B8A6',
    barBgColor: '#FFFFFF',
    textColor: '#0F172A',
    symbolColor: '#FFFFFF'
  },
  {
    id: 'amber-sun',
    name: '活力暖橙',
    accentColor: '#F59E0B',
    barBgColor: '#FFFFFF',
    textColor: '#111111',
    symbolColor: '#FFFFFF'
  },
  {
    id: 'night-ink',
    name: '暗夜极简',
    accentColor: '#262B3A',
    barBgColor: '#F8FAFC',
    textColor: '#0F172A',
    symbolColor: '#FFFFFF'
  },
  {
    id: 'christmas-classic',
    name: '圣诞红绿',
    accentColor: '#C82333',
    barBgColor: '#FFFDF7',
    textColor: '#14532D',
    symbolColor: '#FFFFFF'
  }
];

export const DEFAULT_BIRTHDAY_STYLE_CONFIG: BirthdayStyleConfig = {
  displayMode: 'ymd',
  dateFormat: 'en',
  colorThemeId: 'coral-classic',
  accentColor: '#E55B4D',
  barBgColor: '#FFFFFF',
  textColor: '#111111',
  symbolColor: '#FFFFFF',
  pickerYRatio: 0.21,
  scale: 1.0,
  cornerRadius: 64,
  showOkButton: true,
  okYRatio: 0.58,
  okLabel: 'OK',
  collapseDuration: 0.45,
  entranceFade: false,
  fontFamily: FONT_OPTIONS[0].value,
  minYear: 1950,
  maxYear: 2030
};

export interface RenderBirthdayFrameOptions {
  backdrop?: 'transparent' | 'green' | 'black';
  totalDuration?: number;
  manualTrigger?: BirthdayManualTrigger | null;
  overrideState?: BirthdayEvaluatedState | null;
}

function actionToField(field: BirthdayField): {
  plusAction: BirthdayActionId;
  minusAction: BirthdayActionId;
} {
  if (field === 'month') return { plusAction: 'M+', minusAction: 'M-' };
  if (field === 'day') return { plusAction: 'D+', minusAction: 'D-' };
  return { plusAction: 'Y+', minusAction: 'Y-' };
}

function parseActionFieldAndDir(
  action: BirthdayActionId
): { field: BirthdayField; direction: 1 | -1 } | null {
  switch (action) {
    case 'M+':
      return { field: 'month', direction: 1 };
    case 'M-':
      return { field: 'month', direction: -1 };
    case 'D+':
      return { field: 'day', direction: 1 };
    case 'D-':
      return { field: 'day', direction: -1 };
    case 'Y+':
      return { field: 'year', direction: 1 };
    case 'Y-':
      return { field: 'year', direction: -1 };
    default:
      return null;
  }
}

export function computeBirthdayGeometry(
  style: BirthdayStyleConfig,
  canvasWidth = FRAME_WIDTH,
  canvasHeight = FRAME_HEIGHT
): BirthdayGeometry {
  const fields = getVisibleFields(style.displayMode, style.dateFormat);
  const colCount = fields.length;
  const baseColWidth = 316 * style.scale;
  const totalWidth = baseColWidth * colCount;
  const capHeight = 104 * style.scale;
  const barHeight = 108 * style.scale;
  const totalExpandedHeight = barHeight + capHeight * 2;

  const left = (canvasWidth - totalWidth) / 2;
  const centerY = Math.max(
    totalExpandedHeight / 2 + 44,
    Math.min(canvasHeight - totalExpandedHeight / 2 - 44, canvasHeight * style.pickerYRatio)
  );
  const barY = centerY - barHeight / 2;
  const capRadius = Math.min(style.cornerRadius * style.scale, baseColWidth * 0.34, capHeight * 0.88);

  const columns: BirthdayColumnGeometry[] = fields.map((field, idx) => {
    const x = left + idx * baseColWidth;
    const { plusAction, minusAction } = actionToField(field);
    return {
      field,
      plusAction,
      minusAction,
      plusRect: { x, y: barY - capHeight, width: baseColWidth, height: capHeight },
      barRect: { x, y: barY, width: baseColWidth, height: barHeight },
      minusRect: { x, y: barY + barHeight, width: baseColWidth, height: capHeight }
    };
  });

  const okWidth = 330 * style.scale;
  const okHeight = 108 * style.scale;
  const okCenterY = Math.max(
    okHeight / 2 + 40,
    Math.min(canvasHeight - okHeight / 2 - 40, canvasHeight * style.okYRatio)
  );
  const okRect = {
    x: (canvasWidth - okWidth) / 2,
    y: okCenterY - okHeight / 2,
    width: okWidth,
    height: okHeight,
    radius: Math.min(34 * style.scale, okHeight * 0.42)
  };

  return {
    columns,
    barBounds: {
      x: left,
      y: barY,
      width: totalWidth,
      height: barHeight
    },
    pickerBounds: {
      x: left,
      y: barY - capHeight,
      width: totalWidth,
      height: totalExpandedHeight
    },
    okRect,
    capRadius,
    capHeight,
    barHeight
  };
}

export function hitTestBirthday(
  logicalX: number,
  logicalY: number,
  geometry: BirthdayGeometry,
  style: BirthdayStyleConfig,
  isCollapsed: boolean
): BirthdayHitResult | null {
  if (isCollapsed) {
    const b = geometry.barBounds;
    const pad = 12 * style.scale;
    if (
      logicalX >= b.x - pad &&
      logicalX <= b.x + b.width + pad &&
      logicalY >= b.y - pad &&
      logicalY <= b.y + b.height + pad
    ) {
      return { kind: 'collapsed-bar' };
    }
    return null;
  }

  for (const col of geometry.columns) {
    if (pointInRect(logicalX, logicalY, col.plusRect)) {
      return { kind: 'action', action: col.plusAction };
    }
    if (pointInRect(logicalX, logicalY, col.minusRect)) {
      return { kind: 'action', action: col.minusAction };
    }
  }

  if (style.showOkButton && pointInRect(logicalX, logicalY, geometry.okRect)) {
    return { kind: 'action', action: 'OK' };
  }

  return null;
}

function pointInRect(
  x: number,
  y: number,
  rect: { x: number; y: number; width: number; height: number }
): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Computes deterministic date, active column step animation, and OK collapse state at timeSec.
 */
export function computeBirthdayStateAtTime(
  events: BirthdayTimelineEvent[],
  initialDate: DateValue,
  timeSec: number,
  style: BirthdayStyleConfig
): BirthdayEvaluatedState {
  let currentDate: DateValue = { ...initialDate };
  let activeStep: BirthdayActiveStepState | null = null;
  let firstOkTime: number | null = null;

  for (const ev of events) {
    if (ev.type !== 'action' || !ev.action) continue;
    if (ev.startTime > timeSec + 1e-6) break;

    if (ev.action === 'OK') {
      if (firstOkTime === null) {
        firstOkTime = ev.startTime;
      }
      continue;
    }

    const prevDate = currentDate;
    const nextDate = applyBirthdayAction(prevDate, ev.action, style.minYear, style.maxYear);
    currentDate = nextDate;

    if (timeSec >= ev.startTime && timeSec < ev.endTime) {
      const parsed = parseActionFieldAndDir(ev.action);
      if (parsed) {
        activeStep = {
          field: parsed.field,
          action: ev.action,
          direction: parsed.direction,
          prevDate,
          nextDate,
          progress: (timeSec - ev.startTime) / Math.max(0.01, ev.duration)
        };
      }
    }
  }

  let collapseProgress = 0;
  let okPressProgress = 0;

  if (firstOkTime !== null) {
    const dt = Math.max(0, timeSec - firstOkTime);
    okPressProgress = Math.min(1, dt / 0.14);
    const collapseDur = Math.max(0.18, style.collapseDuration);
    const rawCollapse = Math.max(0, Math.min(1, (dt - 0.05) / collapseDur));
    collapseProgress = easeInOutCubic(rawCollapse);
  }

  return {
    date: currentDate,
    activeStep,
    collapseProgress,
    okPressProgress,
    isCollapsed: collapseProgress >= 0.99
  };
}

/**
 * Pure deterministic 1080x1920 Canvas 2D renderer for the Birthday Picker module.
 */
export function renderBirthdayFrame(
  ctx: CanvasRenderingContext2D,
  style: BirthdayStyleConfig,
  initialDate: DateValue,
  events: BirthdayTimelineEvent[],
  timeSec: number,
  opts: RenderBirthdayFrameOptions = {}
): BirthdayGeometry {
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

  const geometry = computeBirthdayGeometry(style, FRAME_WIDTH, FRAME_HEIGHT);
  const state = opts.overrideState
    ? opts.overrideState
    : computeBirthdayStateAtTime(events, initialDate, timeSec, style);

  const p = Math.max(0, Math.min(1, state.collapseProgress));
  const capVisibleFactor = 1 - p;

  const isChristmas = style.colorThemeId === 'christmas-classic';
  const christmasGreen = '#15803D';

  // 1. Draw top (+) and bottom (-) scalloped caps BEHIND the white center bar
  if (capVisibleFactor > 0.005) {
    const currentCapH = geometry.capHeight * capVisibleFactor;
    const capAlpha = Math.max(0, 1 - Math.max(0, p - 0.72) / 0.28);
    const symbolAlpha = Math.max(0, 1 - p * 1.6);

    geometry.columns.forEach((col, colIdx) => {
      const isPlusActive = state.activeStep?.action === col.plusAction;
      const isMinusActive = state.activeStep?.action === col.minusAction;
      const plusPress = isPlusActive && state.activeStep ? pressPulse(state.activeStep.progress) : 0;
      const minusPress = isMinusActive && state.activeStep ? pressPulse(state.activeStep.progress) : 0;
      const topAccent = isChristmas && colIdx % 2 === 1 ? christmasGreen : style.accentColor;
      const bottomAccent = isChristmas && colIdx % 2 === 0 ? christmasGreen : style.accentColor;
      const topCapY = geometry.barBounds.y - currentCapH;
      const topCapR = Math.min(geometry.capRadius, currentCapH);

      // Top (+) cap
      drawCap(ctx, {
        x: col.plusRect.x,
        y: topCapY,
        width: col.plusRect.width,
        height: currentCapH + 2,
        radius: topCapR,
        side: 'top',
        accentColor: topAccent,
        symbolColor: style.symbolColor,
        capAlpha,
        symbolAlpha,
        pressAmount: plusPress,
        scale: style.scale
      });

      if (isChristmas && capAlpha > 0.05) {
        ctx.save();
        ctx.globalAlpha *= capAlpha;
        drawSnowCap(
          ctx,
          col.plusRect.x + 2 * style.scale,
          topCapY,
          col.plusRect.width - 4 * style.scale,
          Math.max(10, currentCapH * 0.22),
          topCapR,
          style.scale
        );
        ctx.restore();
      }

      // Bottom (-) cap
      drawCap(ctx, {
        x: col.minusRect.x,
        y: geometry.barBounds.y + geometry.barBounds.height - 2,
        width: col.minusRect.width,
        height: currentCapH + 2,
        radius: topCapR,
        side: 'bottom',
        accentColor: bottomAccent,
        symbolColor: style.symbolColor,
        capAlpha,
        symbolAlpha,
        pressAmount: minusPress,
        scale: style.scale
      });
    });
  }

  // 2. Draw center white band (drawn OVER the caps so caps retract cleanly behind it,
  //    and morphs corners into a rounded rectangle as collapseProgress -> 1)
  const barExpandPx = geometry.barHeight * 0.08 * p;
  const barX = geometry.barBounds.x;
  const barY = geometry.barBounds.y - barExpandPx / 2;
  const barW = geometry.barBounds.width;
  const barH = geometry.barBounds.height + barExpandPx;
  const finalBarRadius = Math.min(
    barH * 0.36,
    Math.max(26 * style.scale, geometry.capRadius * 0.52)
  );
  const currentBarRadius = finalBarRadius * p;

  ctx.save();
  ctx.shadowColor = `rgba(0, 0, 0, ${0.18 + 0.1 * p})`;
  ctx.shadowBlur = (16 + 10 * p) * style.scale;
  ctx.shadowOffsetY = (4 + 2 * p) * style.scale;
  ctx.fillStyle = style.barBgColor;
  roundedRectPath(ctx, barX, barY, barW, barH, currentBarRadius);
  ctx.fill();
  ctx.restore();

  // Subtle inner edge sheen on collapsed pill (or warm gold trim for Christmas theme)
  if (isChristmas) {
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
    ctx.lineWidth = Math.max(2, 2.8 * style.scale);
    roundedRectPath(ctx, barX + 1.5, barY + 1.5, barW - 3, barH - 3, Math.max(0, currentBarRadius - 1.5));
    ctx.stroke();
    ctx.restore();
  } else if (p > 0.2) {
    ctx.save();
    ctx.strokeStyle = `rgba(0, 0, 0, ${0.06 * p})`;
    ctx.lineWidth = Math.max(1.5, 2 * style.scale);
    roundedRectPath(ctx, barX + 1, barY + 1, barW - 2, barH - 2, Math.max(0, currentBarRadius - 1));
    ctx.stroke();
    ctx.restore();
  }

  // 3. Draw date labels inside each column (with smooth vertical roll when active)
  const centerTextY = barY + barH / 2;
  for (const col of geometry.columns) {
    ctx.save();
    roundedRectPath(ctx, barX, barY, barW, barH, currentBarRadius);
    ctx.clip();

    // Also clip horizontally to column so rolling text stays tidy
    ctx.beginPath();
    ctx.rect(col.barRect.x, barY, col.barRect.width, barH);
    ctx.clip();

    const colCenterX = col.barRect.x + col.barRect.width / 2;
    const isRolling = state.activeStep && state.activeStep.field === col.field;

    if (isRolling && state.activeStep) {
      const rollT = Math.min(1, state.activeStep.progress / 0.62);
      const eased = easeOutCubic(rollT);
      const dir = state.activeStep.direction; // +1 rolls upward, -1 rolls downward
      const shift = barH * 0.72;

      const oldLabel = formatFieldValue(col.field, state.activeStep.prevDate, style.dateFormat);
      const newLabel = formatFieldValue(col.field, state.activeStep.nextDate, style.dateFormat);

      if (1 - eased > 0.01) {
        drawColumnText(
          ctx,
          oldLabel,
          colCenterX,
          centerTextY - dir * shift * eased,
          col.barRect.width,
          barH,
          style,
          1 - eased
        );
      }
      if (eased > 0.01) {
        drawColumnText(
          ctx,
          newLabel,
          colCenterX,
          centerTextY + dir * shift * (1 - eased),
          col.barRect.width,
          barH,
          style,
          eased
        );
      }
    } else {
      const label = formatFieldValue(col.field, state.date, style.dateFormat);
      drawColumnText(ctx, label, colCenterX, centerTextY, col.barRect.width, barH, style, 1);
    }

    ctx.restore();
  }

  // Festive holly berry badge on the top-left corner of the date bar
  if (isChristmas) {
    drawHollyCluster(ctx, barX + 12 * style.scale, barY + 6 * style.scale, 0.85 * style.scale, -0.15);
  }

  // 4. Draw bottom OK button (when enabled and not fully faded out)
  if (style.showOkButton) {
    const okAlpha = Math.max(0, 1 - p * 1.45);
    if (okAlpha > 0.01) {
      const ok = geometry.okRect;
      const cx = ok.x + ok.width / 2;
      const cy = ok.y + ok.height / 2;
      const tapScale =
        state.okPressProgress > 0 && state.okPressProgress < 1
          ? 1 - 0.08 * Math.sin(state.okPressProgress * Math.PI)
          : 1;
      const collapseScale = 1 - 0.22 * p;
      const finalScale = tapScale * collapseScale;

      ctx.save();
      ctx.globalAlpha *= okAlpha;
      ctx.translate(cx, cy);
      ctx.scale(finalScale, finalScale);
      ctx.translate(-cx, -cy);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
      ctx.shadowBlur = 18 * style.scale;
      ctx.shadowOffsetY = 6 * style.scale;
      ctx.fillStyle = style.accentColor;
      roundedRectPath(ctx, ok.x, ok.y, ok.width, ok.height, ok.radius);
      ctx.fill();
      ctx.restore();

      // Subtle top highlight sheen
      ctx.save();
      const grad = ctx.createLinearGradient(ok.x, ok.y, ok.x, ok.y + ok.height);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      roundedRectPath(ctx, ok.x, ok.y, ok.width, ok.height, ok.radius);
      ctx.fill();
      ctx.restore();

      // Press flash highlight
      if (state.okPressProgress > 0 && state.okPressProgress < 1) {
        const flashAlpha = 0.24 * Math.sin(state.okPressProgress * Math.PI);
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
        roundedRectPath(ctx, ok.x, ok.y, ok.width, ok.height, ok.radius);
        ctx.fill();
        ctx.restore();
      }

      const okText = (style.okLabel || 'OK').trim() || 'OK';
      let fontSize = Math.round(ok.height * 0.48);
      ctx.font = `900 ${fontSize}px ${style.fontFamily}`;
      const maxW = ok.width - 36 * style.scale;
      const measured = ctx.measureText(okText).width;
      if (measured > maxW) {
        fontSize = Math.max(20, Math.floor((fontSize * maxW) / measured));
        ctx.font = `900 ${fontSize}px ${style.fontFamily}`;
      }
      ctx.fillStyle = style.symbolColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(okText, cx, cy + fontSize * 0.03);

      if (isChristmas) {
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
        ctx.lineWidth = Math.max(2, 3 * style.scale);
        roundedRectPath(ctx, ok.x + 1.5, ok.y + 1.5, ok.width - 3, ok.height - 3, Math.max(2, ok.radius - 1.5));
        ctx.stroke();
        ctx.restore();

        drawSantaHat(ctx, ok.x + 28 * style.scale, ok.y + 6 * style.scale, 64 * style.scale, -0.34);
        drawFourPointSparkle(ctx, ok.x + ok.width - 28 * style.scale, ok.y + 24 * style.scale, 10 * style.scale, '#FDE047', 0.95);
      }

      ctx.restore();
    }
  }

  ctx.restore();
  return geometry;
}

function pressPulse(progress: number): number {
  if (progress <= 0 || progress >= 1) return 0;
  // Quick punch during first 65% of the step
  const t = Math.min(1, progress / 0.65);
  return Math.sin(t * Math.PI);
}

interface DrawCapParams {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  side: 'top' | 'bottom';
  accentColor: string;
  symbolColor: string;
  capAlpha: number;
  symbolAlpha: number;
  pressAmount: number;
  scale: number;
}

function drawCap(ctx: CanvasRenderingContext2D, params: DrawCapParams): void {
  const {
    x,
    y,
    width,
    height,
    radius,
    side,
    accentColor,
    symbolColor,
    capAlpha,
    symbolAlpha,
    pressAmount,
    scale
  } = params;

  ctx.save();
  ctx.globalAlpha *= capAlpha;

  // Clip path for top-rounded or bottom-rounded cap
  const buildPath = () => {
    const r = Math.max(0, Math.min(radius, width / 2, height));
    ctx.beginPath();
    if (side === 'top') {
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + width - r, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + r);
      ctx.lineTo(x + width, y + height);
      ctx.lineTo(x, y + height);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + width, y);
      ctx.lineTo(x + width, y + height - r);
      ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
      ctx.lineTo(x + r, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - r);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // Soft outer shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 14 * scale;
  ctx.shadowOffsetY = (side === 'top' ? -2 : 4) * scale;
  ctx.fillStyle = accentColor;
  buildPath();
  ctx.fill();
  ctx.restore();

  // Clip inside cap for press feedback + symbol
  ctx.save();
  buildPath();
  ctx.clip();

  if (pressAmount > 0.01) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.24 * pressAmount})`;
    ctx.fillRect(x, y, width, height);
  }

  if (symbolAlpha > 0.01) {
    const cx = x + width / 2;
    const cy = y + (side === 'top' ? (height - 2) / 2 : (height + 2) / 2);
    const arm = 17 * scale * (1 + 0.14 * pressAmount);
    const strokeW = Math.max(4, 6.8 * scale);

    ctx.globalAlpha *= symbolAlpha;
    ctx.strokeStyle = symbolColor;
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - arm, cy);
    ctx.lineTo(cx + arm, cy);
    if (side === 'top') {
      ctx.moveTo(cx, cy - arm);
      ctx.lineTo(cx, cy + arm);
    }
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function drawColumnText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  colWidth: number,
  barHeight: number,
  style: BirthdayStyleConfig,
  alpha: number
): void {
  let fontSize = Math.round(barHeight * 0.54);
  const maxWidth = Math.max(60, colWidth - 34 * style.scale);
  ctx.font = `800 ${fontSize}px ${style.fontFamily}`;

  const measured = ctx.measureText(text).width;
  if (measured > maxWidth) {
    fontSize = Math.max(20, Math.floor((fontSize * maxWidth) / measured));
    ctx.font = `800 ${fontSize}px ${style.fontFamily}`;
  }

  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = style.textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + fontSize * 0.04);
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
