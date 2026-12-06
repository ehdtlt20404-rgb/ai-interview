import * as Phaser from 'phaser';

import { ANCHOR_ABOVE_FEET, attachRig, createCharacterRig, type CharacterRig } from '../character/characterRig';
import { ANIM, type Direction } from '../character/frames';
import type { CharacterAppearanceV2 } from '../character/limezu/appearanceV2';
import { characterDepth } from '../config/depth';
import { TILE, TILE_SCALE } from '../config/world';
import { nextWaypoint, type NpcRoute } from '../maps/townLayout';

/** NPC 걷기 속도(px/s)와 모퉁이에서 쉬는 시간(ms) */
const NPC_SPEED = 55;
const PAUSE_MIN = 300;
const PAUSE_MAX = 1800;

/** 앵커 → 발 아래끝 (px). 플레이어처럼 깊이 = 발 y */
const FOOT_FROM_ANCHOR = ANCHOR_ABOVE_FEET * TILE_SCALE;

const tileCenter = ([x, y]: readonly [number, number]) => ({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE });

/**
 * 인도를 걷는 사람 (LimeZu 부품 랜덤 조합, 못 그리면 코드 생성 캐릭터). 물리 없음 → 플레이어와 부딪히지 않고 통과.
 * 웨이포인트 사이는 같은 행·열이라 직선으로 걷는다. 애니메이션은 플레이어와 같은 키 (walk-{dir}, idle-{dir})
 */
export class Npc {
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly rig: CharacterRig;
  private index: number;
  private previous: number | null = null;
  private pauseMs = 0;
  private facing: Direction = 'down';

  constructor(
    scene: Phaser.Scene,
    look: CharacterAppearanceV2,
    private readonly route: NpcRoute,
    start: number,
  ) {
    this.index = start;
    const p = tileCenter(route.points[start]!);
    this.rig = createCharacterRig(scene, look);
    this.sprite = scene.add.sprite(p.x, p.y, this.rig.key).setScale(TILE_SCALE);
    attachRig(this.sprite, this.rig);
    this.sprite.anims.play(ANIM.idle('down'));
    this.sprite.setDepth(characterDepth(p.y + FOOT_FROM_ANCHOR));
    this.advance();
  }

  private advance(): void {
    const next = nextWaypoint(this.route, this.index, this.previous, Math.random());
    this.previous = this.index;
    this.index = next;
  }

  private face(dx: number, dy: number): void {
    this.facing = dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down';
    this.sprite.anims.play(ANIM.walk(this.facing), true);
  }

  update(deltaMs: number): void {
    if (this.pauseMs > 0) {
      this.pauseMs -= deltaMs;
      return;
    }
    const target = tileCenter(this.route.points[this.index]!);
    const dx = target.x - this.sprite.x;
    const dy = target.y - this.sprite.y;
    const dist = Math.hypot(dx, dy);
    const step = (NPC_SPEED * deltaMs) / 1000;
    if (dist <= step) {
      this.sprite.setPosition(target.x, target.y);
      this.sprite.anims.play(ANIM.idle(this.facing), true);
      this.pauseMs = Phaser.Math.Between(PAUSE_MIN, PAUSE_MAX);
      this.advance();
    } else {
      this.face(Math.sign(Math.round(dx)), Math.sign(Math.round(dy)));
      this.sprite.setPosition(this.sprite.x + (dx / dist) * step, this.sprite.y + (dy / dist) * step);
    }
    this.sprite.setDepth(characterDepth(this.sprite.y + FOOT_FROM_ANCHOR));
  }
}
