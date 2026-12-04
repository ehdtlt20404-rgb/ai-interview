import * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import { REGISTRY_DEBUG_TILES } from '../config/keys';
import { URBAN_SHEET } from '../maps/urbanTiles';

/** Kenney RPG Urban Pack 타일시트를 불러온 뒤 마을(또는 개발용 타일 목록)로 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    const url = `${import.meta.env.BASE_URL}${URBAN_SHEET.path}`;
    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => devLog(`[ASSET] load key=${key} ok=true`));
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) =>
      devLog(`[ASSET] load key=${file.key} ok=false`),
    );
    // 같은 이미지를 타일셋용(image)과 NPC 프레임용(16×16 spritesheet)으로
    this.load.image(URBAN_SHEET.imageKey, url);
    this.load.spritesheet(URBAN_SHEET.sheetKey, url, {
      frameWidth: URBAN_SHEET.tileSize,
      frameHeight: URBAN_SHEET.tileSize,
    });
  }

  create(): void {
    if (!this.textures.exists(URBAN_SHEET.imageKey)) {
      this.add
        .text(16, 16, '마을 이미지를 불러오지 못했습니다. 새로고침해 주세요.', { fontSize: '16px', color: '#ffffff' })
        .setScrollFactor(0);
      return;
    }
    this.scene.start(this.registry.get(REGISTRY_DEBUG_TILES) === true ? 'DebugTilesScene' : 'TownScene');
  }
}
