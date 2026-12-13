import type { ComputedKeyboardGeometry, KeyboardLayout, KeyboardStyleConfig, TimelineEvent } from './types.ts';

/**
 * Modular scene layer interface.
 * V1 ships KeyboardLayer; V2+ can add BirthdayInputLayer, ResultCardLayer, StickersLayer
 * into the same compositor pipeline without changing the renderer or exporter.
 */
export interface SceneRenderContext {
  width: number;
  height: number;
  timeSec: number;
  totalDuration: number;
  events: TimelineEvent[];
}

export interface SceneLayer {
  id: string;
  name: string;
  render(
    ctx: CanvasRenderingContext2D,
    scene: SceneRenderContext,
    style: KeyboardStyleConfig,
    layout: KeyboardLayout
  ): ComputedKeyboardGeometry | void;
}
