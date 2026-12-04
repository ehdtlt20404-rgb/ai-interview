import * as Phaser from 'phaser';

import { URBAN_SHEET } from '../maps/urbanTiles';

const SCALE = 3;
const CELL = URBAN_SHEET.tileSize * SCALE;
const GAP = 14;

/**
 * 개발용 타일 카탈로그 (/town?debugTiles=1, 개발 모드에서만): 타일시트 전체를 인덱스 번호와 함께 격자로.
 * 방향키·드래그로 스크롤.
 */
export class DebugTilesScene extends Phaser.Scene {
  constructor() {
    super('DebugTilesScene');
  }

  create(): void {
    const { columns, rows } = URBAN_SHEET;
    const pitch = CELL + GAP;
    this.cameras.main.setBackgroundColor('#2f6fd1');
    for (let i = 0; i < columns * rows; i++) {
      const x = (i % columns) * pitch + 8;
      const y = Math.floor(i / columns) * pitch + 8;
      this.add.rectangle(x, y, CELL, CELL, 0xff00ff, 0.35).setOrigin(0).setStrokeStyle(1, 0xffffff, 0.5);
      this.add.image(x, y, URBAN_SHEET.sheetKey, i).setOrigin(0).setScale(SCALE);
      this.add
        .text(x + CELL / 2, y + CELL + 1, String(i), { fontSize: '11px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0.5, 0);
    }
    const width = columns * pitch + 16;
    const height = rows * pitch + 16;
    const cam = this.cameras.main;
    cam.setBounds(0, 0, width, height);

    const keys = this.input.keyboard!.createCursorKeys();
    this.events.on(Phaser.Scenes.Events.UPDATE, () => {
      const speed = 12;
      cam.scrollX += (keys.right.isDown ? speed : 0) - (keys.left.isDown ? speed : 0);
      cam.scrollY += (keys.down.isDown ? speed : 0) - (keys.up.isDown ? speed : 0);
    });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      if (pointer.isDown) {
        cam.scrollX -= pointer.x - pointer.prevPosition.x;
        cam.scrollY -= pointer.y - pointer.prevPosition.y;
      }
    });
    this.add
      .text(8, 8, '타일 카탈로그 (방향키·드래그로 이동)', { fontSize: '14px', color: '#ffffff', backgroundColor: '#000000aa' })
      .setScrollFactor(0)
      .setDepth(10);
  }
}
