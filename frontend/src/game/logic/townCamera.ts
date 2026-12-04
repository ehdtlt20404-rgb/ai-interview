import { devLog } from '../../lib/devLog';

/** 카메라 추적 보간 (1 = 즉시, 작을수록 부드럽게 따라감) */
export const FOLLOW_LERP = 0.1;

/** TownScene이 쓰는 카메라 기능만 (테스트에서 가짜로 바꿔 끼울 수 있게) */
export interface FollowCamera {
  readonly scrollX: number;
  readonly scrollY: number;
  startFollow(target: object, roundPixels?: boolean, lerpX?: number, lerpY?: number): unknown;
  setSize(width: number, height: number): unknown;
  setZoom(zoom: number): unknown;
  setBounds(x: number, y: number, width: number, height: number): unknown;
}

export interface WorldBounds {
  width: number;
  height: number;
}

/**
 * 플레이어 추적 유지. 리사이즈 때는 크기·줌·경계만 바꾸고(centerOn·setScroll 금지),
 * 추적이 풀려 있으면 다시 건다. Phaser 카메라의 추적 대상은 내부 필드 _follow라
 * 있으면 그것으로, 없으면 직접 둔 플래그로 판단한다.
 */
export class CameraFollow {
  private flag = false;

  constructor(
    private readonly camera: FollowCamera,
    private readonly target: object,
  ) {}

  get following(): boolean {
    const follow = (this.camera as unknown as { _follow?: unknown })._follow;
    return follow === undefined ? this.flag : follow === this.target;
  }

  /** 추적 시작 → 성공 여부 */
  follow(): boolean {
    this.camera.startFollow(this.target, true, FOLLOW_LERP, FOLLOW_LERP);
    this.flag = true;
    const ok = this.following;
    devLog(`[CAM] follow target=player ok=${ok}`);
    return ok;
  }

  /** 화면 크기 변경 → 카메라 크기·줌·경계, 그다음 추적 재확인 */
  resize(width: number, height: number, zoom: number, world: WorldBounds): boolean {
    this.camera.setSize(width, height);
    this.camera.setZoom(zoom);
    this.camera.setBounds(0, 0, world.width, world.height);
    if (!this.following) {
      this.camera.startFollow(this.target, true, FOLLOW_LERP, FOLLOW_LERP);
      this.flag = true;
    }
    const following = this.following;
    devLog(
      `[CAM] resize w=${Math.round(width)} h=${Math.round(height)} following=${following} scrollX=${Math.round(this.camera.scrollX)} scrollY=${Math.round(this.camera.scrollY)}`,
    );
    return following;
  }
}

/**
 * 미니맵 카메라가 가릴 목록. 지금 미니맵은 React SVG(HUD)라 Phaser 미니맵 카메라가 없고,
 * main 카메라에는 ignore를 걸지 않는다. 미니맵 카메라를 만들게 되면 이 목록(HUD 요소·글자)만 넘길 것 —
 * 플레이어는 절대 들어가지 않는다.
 */
export function minimapIgnoreList<T>(hudObjects: readonly T[], player: T): T[] {
  const list = hudObjects.filter((o) => o !== player);
  devLog(`[MINIMAP] ignore count=${list.length} includesPlayer=${list.includes(player)}`);
  return list;
}
