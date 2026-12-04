import * as Phaser from 'phaser';

import { devLog } from '../../lib/devLog';
import { TILE_SCALE } from '../config/world';
import { EMPTY, LAYER_ORDER, composeTown, type LayerName, type TownLayout, type TownMap } from './townLayout';
import { URBAN_SHEET } from './urbanTiles';

/** above는 캐릭터(깊이 = y px)보다 항상 위 */
export const ABOVE_DEPTH = 100_000;
const LAYER_DEPTH: Record<LayerName, number> = { ground: -40, deco: -30, objects: -20, detail: -10, above: ABOVE_DEPTH };

export interface TownTilemap {
  map: TownMap;
  tilemap: Phaser.Tilemaps.Tilemap;
  layers: Record<LayerName, Phaser.Tilemaps.TilemapLayer>;
  /** 충돌 레이어 (objects) */
  collision: Phaser.Tilemaps.TilemapLayer;
}

/** 레이아웃 → Phaser 타일맵 (레이어마다 ×3, objects는 인덱스 목록으로 충돌) */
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
  const collision = layers.objects;
  collision.setCollision(map.collideIndices);
  const collideTiles = map.layers.objects.flat().filter((t) => map.collideIndices.includes(t)).length;
  devLog(`[TOWN] tilemap layers=${LAYER_ORDER.length} collideTiles=${collideTiles} size=${map.width}x${map.height}`);
  return { map, tilemap, layers, collision };
}
