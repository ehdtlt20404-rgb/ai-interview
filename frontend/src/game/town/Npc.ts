import * as Phaser from 'phaser';

import { characterDepth } from '../config/depth';
import { TILE, TILE_SCALE } from '../config/world';
import { nextWaypoint, type NpcRoute } from '../maps/townLayout';
import { PERSON_FRAME, URBAN_SHEET } from '../maps/urbanTiles';

/** NPC 걷기 속도(px/s)와 모퉁이에서 쉬는 시간(ms) */
const NPC_SPEED = 55;
const PAUSE_MIN = 300;
const PAUSE_MAX = 1800;

type Facing = 'side' | 'front' | 'back';

/** 스프라이트 중심 → 발(아래 끝) 거리 px. 플레이어처럼 깊이 = 발 y */
const FOOT_FROM_CENTER = TILE / 2;

const tileCenter = ([x, y]: readonly [number, number]) => ({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE });

/** 사람 1명의 걷기 애니메이션 (전역 키, 사람·방향별 1번만 등록) */
function ensureAnims(scene: Phaser.Scene, person: number): void {
  for (const facing of ['side', 'front', 'back'] as const) {
    const key = `npc-${person}-${facing}`;
    if (scene.anims.exists(key)) continue;
    const base = person + PERSON_FRAME[facing];
    const row = PERSON_FRAME.row;
    scene.anims.create({
      key,
      frames: [base + row, base, base + row * 2, base].map((frame) => ({ key: URBAN_SHEET.sheetKey, frame })),
      frameRate: 6,
      repeat: -1,
    });
  }
}

/**
 * 인도를 걷는 사람 (Kenney 캐릭터). 물리 없음 → 플레이어와 부딪히지 않고 통과.
 * 웨이포인트 사이는 같은 행·열이라 직선으로 걷는다. 깊이는 발 y (스프라이트 아래 끝).
 */
export class Npc {
  readonly sprite: Phaser.GameObjects.Sprite;
  private index: number;
  private previous: number | null = null;
  private pauseMs = 0;

  constructor(
    scene: Phaser.Scene,
    private readonly person: number,
    private readonly route: NpcRoute,
    start: number,
  ) {
    ensureAnims(scene, person);
    this.index = start;
    const p = tileCenter(route.points[start]!);
    this.sprite = scene.add.sprite(p.x, p.y, URBAN_SHEET.sheetKey, person + PERSON_FRAME.front).setScale(TILE_SCALE);
    this.sprite.setDepth(characterDepth(p.y + FOOT_FROM_CENTER));
    this.advance();
  }

  private advance(): void {
    const next = nextWaypoint(this.route, this.index, this.previous, Math.random());
    this.previous = this.index;
    this.index = next;
  }

  private face(dx: number, dy: number): void {
    const facing: Facing = dx !== 0 ? 'side' : dy < 0 ? 'back' : 'front';
    this.sprite.setFlipX(dx > 0); // 원본 옆모습은 왼쪽을 본다
    this.sprite.anims.play(`npc-${this.person}-${facing}`, true);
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
      this.sprite.anims.stop();
      this.sprite.setFrame(this.person + PERSON_FRAME.front);
      this.sprite.setFlipX(false);
      this.pauseMs = Phaser.Math.Between(PAUSE_MIN, PAUSE_MAX);
      this.advance();
    } else {
      this.face(Math.sign(Math.round(dx)), Math.sign(Math.round(dy)));
      this.sprite.setPosition(this.sprite.x + (dx / dist) * step, this.sprite.y + (dy / dist) * step);
    }
    this.sprite.setDepth(characterDepth(this.sprite.y + FOOT_FROM_CENTER));
  }
}
