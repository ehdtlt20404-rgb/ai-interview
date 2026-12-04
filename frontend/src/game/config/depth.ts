/**
 * 마을 깊이 정책 (고정값). 캐릭터·오브젝트는 발 y로 앞뒤가 정해지고, 항상 바닥 위·above 아래에 있다.
 * 맵 높이 66타일 × 48px = 3168 → 캐릭터 깊이 최대 약 100 + 3168 = 3268 < ABOVE.
 */
export const DEPTH = {
  ground: 0,
  deco: 1,
  /** 바닥에 붙은 타일 레이어(건물 벽·소품 아랫부분, 세부 장식) */
  objects: 2,
  detail: 3,
  /** 캐릭터·오브젝트 = characterBase + 발 y */
  characterBase: 100,
  /** 나무 잎·지붕·가로등 윗부분 */
  above: 10_000,
  /** 간판·이름표는 above 바로 위 */
  sign: 10_010,
  label: 10_020,
  /** 충돌 디버그 오버레이 */
  debug: 20_000,
  /** 캔버스 안 HUD (지금 HUD는 React 오버레이라 쓰지 않지만 자리를 정해 둔다) */
  hud: 30_000,
} as const;

/** 발 y(px) → 깊이 */
export function characterDepth(footY: number): number {
  return DEPTH.characterBase + footY;
}
