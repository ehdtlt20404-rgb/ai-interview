import * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import { DEPTH } from '../config/depth';
import { TILE_SCALE } from '../config/world';
import { EMPTY, FILLER_TINT, LAYER_ORDER, composeTown, type LayerName, type TownLayout, type TownMap } from './townLayout';
import { URBAN_SHEET } from './urbanTiles';

/** 바닥 레이어는 캐릭터(100 + 발 y) 아래, above(나무 잎·지붕·가로등 윗부분)는 항상 위 */
export const LAYER_DEPTH: Record<LayerName, number> = {
  ground: DEPTH.ground,
  deco: DEPTH.deco,
  objects: DEPTH.objects,
  detail: DEPTH.detail,
  above: DEPTH.above,
};

export interface TownTilemap {
  map: TownMap;
  tilemap: Phaser.Tilemaps.Tilemap;
  layers: Record<LayerName, Phaser.Tilemaps.TilemapLayer>;
}

/** 레이아웃 → Phaser 타일맵 (레이어마다 ×3). 그림만 — 충돌은 collision.ts의 박스로 따로 만든다 */
export function buildTownTilemap(scene: Phaser.Scene, layout: TownLayout): TownTilemap {
  const map = composeTown(layout);
  const tilemap = scene.make.tilemap({
    tileWidth: URBAN_SHEET.tileSize,
    tileHeight: URBAN_SHEET.tileSize,
    width: map.width,
    height: map.height,
  });
  const tileset = tilemap.addTilesetImage(URBAN_SHEET.imageKey, URBAN_SHEET.imageKey, URBAN_SHEET.tileSize, URBAN_SHEET.tileSize, 0, 0);
  if (!tileset) {
    throw new Error('tileset not loaded');
  }
  const layers = {} as Record<LayerName, Phaser.Tilemaps.TilemapLayer>;
  for (const name of LAYER_ORDER) {
    const layer = tilemap.createBlankLayer(name, tileset, 0, 0, map.width, map.height);
    if (!layer) {
      throw new Error(`layer ${name} failed`);
    }
    // 빈 칸(-1)은 그대로 비워 둔다
    layer.putTilesAt(map.layers[name].map((row) => row.map((t) => (t === EMPTY ? -1 : t))), 0, 0);
    layer.setScale(TILE_SCALE).setDepth(LAYER_DEPTH[name]);
    layers[name] = layer;
  }
  // 일반 건물(진입 불가)은 회색 톤: 문 없는 벽·셔터와 함께 "들어갈 수 없는 건물"로 한눈에 보이게
  for (const f of layout.fillers) {
    for (const name of ['objects', 'detail', 'above'] as const) {
      layers[name].setTint(FILLER_TINT[f.kind], f.tileX, f.tileY, f.widthTiles, f.heightTiles);
    }
  }
  devLog(`[TOWN] tilemap layers=${LAYER_ORDER.length} size=${map.width}x${map.height}`);
  return { map, tilemap, layers };
}
