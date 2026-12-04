import type { ObjectKind } from '../maps/townLayout';

export type Dir = 'up' | 'down' | 'left' | 'right';

/** 막힌 방향으로 이만큼(ms) 계속 누르면 피드백 */
export const BLOCK_HOLD_MS = 300;
/** 계속 밀고 있으면 이 간격(ms)으로 다시 */
export const BLOCK_REPEAT_MS = 700;
/**
 * 막힌 축 속도를 0으로 만들면 다음 물리 스텝에는 부딪히지 않아 blocked가 한 프레임씩 꺼진다.
 * 이 시간(ms) 안에 다시 막히면 계속 막힌 것으로 본다
 */
const BLOCK_GRACE_MS = 150;

export interface BlockState {
  dir: Dir | null;
  held: number;
  grace: number;
  cooldown: number;
}

export const initialBlockState = (): BlockState => ({ dir: null, held: 0, grace: 0, cooldown: 0 });

/** 입력(dx, dy) → 누르고 있는 방향들 */
export function pressedDirs(dx: number, dy: number): Dir[] {
  const dirs: Dir[] = [];
  if (dx < 0) dirs.push('left');
  if (dx > 0) dirs.push('right');
  if (dy < 0) dirs.push('up');
  if (dy > 0) dirs.push('down');
  return dirs;
}

/**
 * 한 프레임 진행. 누르는 방향이 막혀 있는 채로 BLOCK_HOLD_MS가 지나면 fire (이후 BLOCK_REPEAT_MS마다).
 * blocked: 이번 프레임 물리 바디가 막힌 방향
 */
export function stepBlocked(
  state: BlockState,
  pressed: readonly Dir[],
  blocked: Readonly<Record<Dir, boolean>>,
  delta: number,
): { state: BlockState; fire: boolean } {
  const hit = pressed.find((d) => blocked[d]) ?? null;
  let { dir, held, grace } = state;
  if (hit) {
    held = hit === dir ? held + delta : delta;
    dir = hit;
    grace = BLOCK_GRACE_MS;
  } else if (dir && pressed.includes(dir) && grace > 0) {
    held += delta;
    grace -= delta;
  } else {
    dir = null;
    held = 0;
    grace = 0;
  }
  let cooldown = Math.max(0, state.cooldown - delta);
  const fire = dir !== null && held >= BLOCK_HOLD_MS && cooldown === 0;
  if (fire) cooldown = BLOCK_REPEAT_MS;
  return { state: { dir, held, grace, cooldown }, fire };
}

interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const STEP: Record<Dir, readonly [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** 발 박스를 dir로 2px 밀었을 때 닿는 물체 종류 (없으면 맵 가장자리 'world') */
export function blockingKind(foot: PxRect, dir: Dir, boxes: ReadonlyArray<PxRect & { kind: ObjectKind }>): ObjectKind | 'world' {
  const [sx, sy] = STEP[dir];
  const probe = { x: foot.x + sx * 2, y: foot.y + sy * 2, w: foot.w, h: foot.h };
  const hit = boxes.find(
    (b) => probe.x < b.x + b.w && probe.x + probe.w > b.x && probe.y < b.y + b.h && probe.y + probe.h > b.y,
  );
  return hit?.kind ?? 'world';
}
