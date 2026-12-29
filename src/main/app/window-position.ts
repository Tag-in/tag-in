export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SavedBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
}

const GRABBABLE_WIDTH = 100;

const TITLE_BAR_HEIGHT = 40;

const EDGE_TOLERANCE = 10;

function canGrab(left: number, top: number, width: number, area: Area): boolean {
  const visibleRight = Math.min(left + width, area.x + area.width);
  const visibleLeft = Math.max(left, area.x);
  const isWideEnough = visibleRight - visibleLeft >= GRABBABLE_WIDTH;
  const isBelowTop = top >= area.y - EDGE_TOLERANCE;
  const isAboveBottom = top <= area.y + area.height - TITLE_BAR_HEIGHT;

  return isWideEnough && isBelowTop && isAboveBottom;
}

export function visibleBounds(saved: SavedBounds, workAreas: readonly Area[]): SavedBounds {
  const { x: left, y: top, width, height } = saved;

  if (left === undefined || top === undefined) {
    return { width, height };
  }

  const isVisible = workAreas.some((area) => canGrab(left, top, width, area));

  return isVisible ? saved : { width, height };
}
