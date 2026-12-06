import type * as Phaser from 'phaser';

import { lzPart, lzPartTextureKey, lzUrl } from './manifest';

/** preload()에서 부품 이미지를 로더 큐에 넣는다 (이미 있으면 건너뜀). manifest에 없는 id는 무시 (빌더가 폴백) */
export function queueLimezuParts(scene: Phaser.Scene, ids: readonly string[]): void {
  for (const id of new Set(ids)) {
    const entry = lzPart(id);
    const key = lzPartTextureKey(id);
    if (!entry || scene.textures.exists(key)) continue;
    scene.load.image(key, lzUrl(entry));
  }
}

/**
 * create() 이후에 부품을 불러온다 (외형이 바뀐 미리보기 등). 실패한 파일 id 목록을 돌려준다.
 * 이미 모두 있으면 바로 끝난다.
 */
export function loadLimezuParts(scene: Phaser.Scene, ids: readonly string[]): Promise<string[]> {
  const missing = [...new Set(ids)].filter((id) => lzPart(id) && !scene.textures.exists(lzPartTextureKey(id)));
  if (missing.length === 0) return Promise.resolve([]);
  return new Promise((resolve) => {
    const failed: string[] = [];
    const onError = (file: { key: string }) => {
      const id = missing.find((m) => lzPartTextureKey(m) === file.key);
      if (id) failed.push(id);
    };
    scene.load.on('loaderror', onError);
    scene.load.once('complete', () => {
      scene.load.off('loaderror', onError);
      resolve(failed);
    });
    queueLimezuParts(scene, missing);
    scene.load.start();
  });
}
