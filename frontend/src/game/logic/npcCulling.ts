/** 카메라 화면 (월드 px) */
export interface WorldView {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * NPC를 이번 프레임에 움직일지: 카메라 화면을 사방으로 한 화면씩 넓힌 범위(±1화면) 안에 있을 때만.
 * 멀리 있는 NPC는 멈춰 있다가 화면 가까이 오면 다시 걷는다
 */
export function isNearView(x: number, y: number, view: WorldView, margin = 1): boolean {
  const mx = view.width * margin;
  const my = view.height * margin;
  return x >= view.x - mx && x <= view.x + view.width + mx && y >= view.y - my && y <= view.y + view.height + my;
}
