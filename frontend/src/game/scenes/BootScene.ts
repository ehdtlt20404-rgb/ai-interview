import * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import { DEFAULT_APPEARANCE_V2, isValidAppearanceV2 } from '../character/limezu/appearanceV2';
import { queueLimezuParts } from '../character/limezu/loadLimezuParts';
import { REGISTRY_APPEARANCE, REGISTRY_DEBUG_TILES, REGISTRY_LAYOUT } from '../config/keys';
import type { TownLayout } from '../maps/townLayout';
import { URBAN_SHEET } from '../maps/urbanTiles';
import { planTownNpcs, townPartIds } from '../town/npcPlan';

const LZ_PREFIX = 'lz-part-';

/** Kenney RPG Urban Pack 타일시트와 플레이어·NPC의 LimeZu 부품을 불러온 뒤 마을(또는 개발용 타일 목록)로 */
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

    // 캐릭터 부품 (실패해도 진행: 그 캐릭터만 코드 생성으로 폴백)
    const stored: unknown = this.registry.get(REGISTRY_APPEARANCE);
    const player = isValidAppearanceV2(stored) ? stored : DEFAULT_APPEARANCE_V2;
    const layout = this.registry.get(REGISTRY_LAYOUT) as TownLayout | undefined;
    const ids = townPartIds(player, layout ? planTownNpcs(layout) : []);
    queueLimezuParts(this, ids);
    let parts = 0;
    let bytes = 0;
    this.load.on(Phaser.Loader.Events.FILE_LOAD, (file: Phaser.Loader.File) => {
      if (!String(file.key).startsWith(LZ_PREFIX)) return;
      parts++;
      bytes += file.bytesTotal > 0 ? file.bytesTotal : 0;
    });
    this.load.once(Phaser.Loader.Events.COMPLETE, () => devLog(`[ASSET] limezu parts=${parts}/${ids.length} bytes=${bytes}`));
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
