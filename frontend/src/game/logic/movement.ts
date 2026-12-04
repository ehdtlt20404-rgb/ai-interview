export interface Velocity {
  vx: number;
  vy: number;
}

export type Facing = 'up' | 'down' | 'left' | 'right';

/**
 * 입력 방향(dx, dy ∈ -1..1)을 속도로. 대각선은 길이를 speed로 맞춘다 (빨라지지 않게).
 */
export function normalizeVelocity(dx: number, dy: number, speed: number): Velocity {
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    return { vx: 0, vy: 0 };
  }
  return { vx: (dx / length) * speed, vy: (dy / length) * speed };
}

/**
 * 4방향 바라보는 방향. 멈추면 이전 방향 유지.
 * 대각선이면 이전 방향이 눌린 축에 있으면 유지하고, 아니면 세로 방향을 쓴다 (방향 깜빡임 방지).
 */
export function facingFrom(dx: number, dy: number, previous: Facing): Facing {
  const horizontal: Facing | null = dx < 0 ? 'left' : dx > 0 ? 'right' : null;
  const vertical: Facing | null = dy < 0 ? 'up' : dy > 0 ? 'down' : null;
  if (!horizontal && !vertical) {
    return previous;
  }
  if (horizontal && vertical) {
    return previous === horizontal || previous === vertical ? previous : vertical;
  }
  return (horizontal ?? vertical) as Facing;
}

export interface Blocked {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

/**
 * 모서리 걸림 방지: 막힌 쪽으로 가는 축 속도만 0으로, 남은 축은 다시 정규화하지 않고 그대로 둔다.
 * (대각선으로 벽에 붙어 움직이면 벽을 따라 미끄러진다)
 */
export function resolveBlockedAxes(v: Velocity, blocked: Blocked): Velocity {
  const vx = (v.vx < 0 && blocked.left) || (v.vx > 0 && blocked.right) ? 0 : v.vx;
  const vy = (v.vy < 0 && blocked.up) || (v.vy > 0 && blocked.down) ? 0 : v.vy;
  return { vx, vy };
}
