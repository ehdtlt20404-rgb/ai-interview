/** 마을 캔버스가 이 크기보다 작으면 멀리 보이게 줌 아웃 */
export const MIN_VIEW = { width: 1024, height: 640 } as const;
export const SMALL_VIEW_ZOOM = 0.75;

/** 화면 크기 → 카메라 줌. 1024×640 미만(가로나 세로 하나라도)이면 0.75 */
export function townZoomFor(width: number, height: number): number {
  return width < MIN_VIEW.width || height < MIN_VIEW.height ? SMALL_VIEW_ZOOM : 1;
}

/** 월드 좌표 → 화면(캔버스) 좌표 */
export function worldToScreen(
  x: number,
  y: number,
  view: { x: number; y: number; zoom: number },
): { x: number; y: number } {
  return { x: (x - view.x) * view.zoom, y: (y - view.y) * view.zoom };
}
