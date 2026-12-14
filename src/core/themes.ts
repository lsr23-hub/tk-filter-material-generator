import type { ThemeId } from './types.ts';

export interface KeyboardTheme {
  id: ThemeId;
  name: string;
  description: string;
  keyFillRgb: [number, number, number];
  alternateKeyFillRgb?: [number, number, number];
  okKeyFillRgb?: [number, number, number];
  keyTopHighlightAlpha: number;
  keySubtleBorderAlpha: number;
  textColor: string;
  defaultHighlightColor: string;
  defaultKeyOpacity: number;
  festiveChristmas?: boolean;
}

export const KEYBOARD_THEMES: Record<ThemeId, KeyboardTheme> = {
  'tiktok-dark-glow': {
    id: 'tiktok-dark-glow',
    name: '抖音黑透',
    description: '1:1 复刻原图半透明黑底白字，百搭各类人像视频',
    keyFillRgb: [14, 15, 20],
    keyTopHighlightAlpha: 0.08,
    keySubtleBorderAlpha: 0.14,
    textColor: '#FFFFFF',
    defaultHighlightColor: '#FFFDF0',
    defaultKeyOpacity: 0.80
  },
  'frost-glass': {
    id: 'frost-glass',
    name: '磨砂白',
    description: '偏浅灰透明质感，适合暗调夜景或酷炫滤镜底片',
    keyFillRgb: [235, 238, 248],
    keyTopHighlightAlpha: 0.25,
    keySubtleBorderAlpha: 0.35,
    textColor: '#11131A',
    defaultHighlightColor: '#38BDF8',
    defaultKeyOpacity: 0.84
  },
  'neon-cyber': {
    id: 'neon-cyber',
    name: '霓虹紫',
    description: '深靛紫底色搭配高亮霓虹光圈，极具视觉冲击',
    keyFillRgb: [26, 16, 48],
    keyTopHighlightAlpha: 0.14,
    keySubtleBorderAlpha: 0.28,
    textColor: '#F8FAFC',
    defaultHighlightColor: '#FF4FD8',
    defaultKeyOpacity: 0.82
  },
  'christmas-festive': {
    id: 'christmas-festive',
    name: '圣诞欢庆',
    description: '红绿金经典圣诞配色，自带顶部积雪与雪花星光点击特效',
    keyFillRgb: [194, 38, 46],
    alternateKeyFillRgb: [22, 118, 62],
    okKeyFillRgb: [202, 138, 4],
    keyTopHighlightAlpha: 0.18,
    keySubtleBorderAlpha: 0.45,
    textColor: '#FFFFFF',
    defaultHighlightColor: '#FDE047',
    defaultKeyOpacity: 0.90,
    festiveChristmas: true
  }
};

export const THEME_LIST: KeyboardTheme[] = Object.values(KEYBOARD_THEMES);
