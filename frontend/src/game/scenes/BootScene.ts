import * as Phaser from 'phaser';

import { BUILDINGS } from '../config/buildings';
import { TEXTURES } from '../config/keys';
import { PLAYER_SIZE, TILE } from '../config/world';
import { shade } from '../logic/color';
import { buildingRect, doorRect } from '../logic/geometry';
import type { Facing } from '../logic/movement';

/** 외부 이미지 없이 Graphics로 텍스처를 만든다 (스프라이트 교체는 6단계) */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    this.makeGrass();
    this.makeRoad();
    for (const b of BUILDINGS) {
      this.makeBuilding(b.tier, b.color, buildingRect(b), doorRect(b));
    }
    for (const facing of ['up', 'down', 'left', 'right'] as const) {
      this.makePlayer(facing);
    }
    this.scene.start('TownScene');
  }

  private bake(key: string, width: number, height: number, draw: (g: Phaser.GameObjects.Graphics) => void): void {
    const g = this.add.graphics();
    draw(g);
    g.generateTexture(key, width, height);
    g.destroy();
  }

  private makeGrass(): void {
    this.bake(TEXTURES.grass, TILE, TILE, (g) => {
      g.fillStyle(0x7cb36b).fillRect(0, 0, TILE, TILE);
      g.fillStyle(0x6fa65e);
      for (const [x, y] of [
        [5, 7],
        [20, 4],
        [12, 22],
        [26, 18],
        [8, 28],
      ] as const) {
        g.fillRect(x, y, 2, 3);
      }
    });
  }

  private makeRoad(): void {
    this.bake(TEXTURES.road, TILE, TILE, (g) => {
      g.fillStyle(0xd9c49b).fillRect(0, 0, TILE, TILE);
      g.fillStyle(0xcbb58a).fillRect(4, 6, 3, 2).fillRect(20, 18, 4, 2).fillRect(12, 27, 2, 2);
    });
  }

  private makeBuilding(
    tier: string,
    color: number,
    rect: { x: number; y: number; width: number; height: number },
    door: { x: number; y: number; width: number; height: number },
  ): void {
    const { width: w, height: h } = rect;
    const roofH = Math.min(TILE, Math.round(h / 3));
    const dx = door.x - rect.x;
    const dy = door.y - rect.y;
    this.bake(TEXTURES.building(tier), w, h, (g) => {
      // 본체
      g.fillStyle(color).fillRect(0, 0, w, h);
      // 지붕
      g.fillStyle(shade(color, 0.7)).fillRect(0, 0, w, roofH);
      g.fillStyle(shade(color, 0.55)).fillRect(0, roofH - 3, w, 3);
      // 창문 (문 칸 제외)
      g.fillStyle(0xe8f1ff);
      for (let x = 8; x + 12 <= w - 4; x += 24) {
        for (let y = roofH + 8; y + 10 <= h - 6; y += 20) {
          const overlapsDoor = x + 12 > dx - 2 && x < dx + door.width + 2 && y + 10 > dy - 2;
          if (!overlapsDoor) {
            g.fillRect(x, y, 12, 10);
          }
        }
      }
      // 문
      g.fillStyle(0x5b3a1e).fillRect(dx + 4, dy + 2, door.width - 8, door.height - 2);
      g.fillStyle(0xf5d06f).fillRect(dx + door.width - 11, dy + door.height / 2, 3, 3);
      // 외곽선
      g.lineStyle(2, shade(color, 0.45)).strokeRect(1, 1, w - 2, h - 2);
    });
  }

  private makePlayer(facing: Facing): void {
    const s = PLAYER_SIZE;
    const r = s / 2;
    const dot: Record<Facing, [number, number]> = {
      up: [r, 4],
      down: [r, s - 4],
      left: [4, r],
      right: [s - 4, r],
    };
    this.bake(TEXTURES.player(facing), s, s, (g) => {
      g.fillStyle(0x1f2937).fillCircle(r, r, r);
      g.fillStyle(0xfde68a).fillCircle(r, r, r - 2);
      g.fillStyle(0x1f2937).fillCircle(dot[facing][0], dot[facing][1], 3);
    });
  }
}
