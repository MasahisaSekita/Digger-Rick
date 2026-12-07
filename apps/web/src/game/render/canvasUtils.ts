import { CANVAS_HEIGHT } from '../constants';

export function getViewHeight(ctx: CanvasRenderingContext2D): number {
  return ctx.canvas?.height || CANVAS_HEIGHT;
}
