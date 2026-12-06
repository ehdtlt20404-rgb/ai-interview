import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', async () => (await import('../../../test/phaserMock')).phaserModule);

import type * as Phaser from 'phaser';

import { ANCHOR_ABOVE_FEET, applyRigAnimations, createCharacterRig } from '../characterRig';
import { FRAME } from '../frames';
import type { CharacterAppearanceV2 } from './appearanceV2';
import { buildLimezuCharacterTexture, LimezuTextureError } from './buildLimezuCharacterTexture';
import { LZ_FRAME, LZ_FRAME_COUNT } from './limezuFrames';
import { lzPartTextureKey } from './manifest';

const LOOK: CharacterAppearanceV2 = {
  version: 2,
  name: '동이',
  body: 'body-02',
  eyes: 'eyes-01',
  outfit: 'outfit-06-01',
  hair: 'hair-01-04',
  accessory: 'glasses-01',
};

interface Draw {
  src: unknown;
  sx: number;
  sy: number;
}

/** Phaser.Scene 대역: 텍스처 관리자 + 캔버스 컨텍스트 기록 */
function fakeScene(loadedParts: string[]) {
  const textures = new Map<string, { frames: number; draws: Draw[] }>();
  const createCanvas = vi.fn((key: string, w: number, h: number) => {
    const entry = { frames: 1, draws: [] as Draw[] };
    textures.set(key, entry);
    const ctx = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      drawImage: (src: unknown, sx: number, sy: number) => entry.draws.push({ src, sx, sy }),
      fillRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
    };
    return { getContext: () => ctx, add: () => entry.frames++, refresh: () => {} };
  });
  for (const id of loadedParts) textures.set(lzPartTextureKey(id), { frames: 1, draws: [] });
  const scene = {
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => ({ frameTotal: textures.get(key)?.frames ?? 0, getSourceImage: () => ({ part: key }) }),
      createCanvas,
      remove: (key: string) => textures.delete(key),
    },
  };
  return { scene: scene as unknown as Phaser.Scene, textures, createCanvas };
}

const ALL = [LOOK.body, LOOK.eyes, LOOK.outfit, LOOK.hair, LOOK.accessory!];

describe('LimeZu texture builder', () => {
  it('layerOrderIsBodyEyesOutfitHairAccessory', () => {
    const { scene, textures } = fakeScene(ALL);
    const key = buildLimezuCharacterTexture(scene, LOOK);
    expect(key).toMatch(/^lz-[0-9a-f]{8}$/);
    const sheet = textures.get(key)!;
    // 프레임마다 5장, 프레임 72개 + 기본 프레임
    expect(sheet.draws).toHaveLength(LZ_FRAME_COUNT * 5);
    expect(sheet.frames).toBe(LZ_FRAME_COUNT + 1);
    const order = (frame: number) => sheet.draws.slice(frame * 5, frame * 5 + 5).map((d) => (d.src as { part: string }).part);
    const expected = ['body-02', 'eyes-01', 'outfit-06-01', 'hair-01-04', 'glasses-01'].map(lzPartTextureKey);
    expect(order(0)).toEqual(expected);
    expect(order(LZ_FRAME.walk('left', 3))).toEqual(expected);
    // 같은 프레임 좌표에서 그린다 (walk-left 4번째: 2행 15열)
    expect(sheet.draws[LZ_FRAME.walk('left', 3) * 5]).toMatchObject({ sx: 15 * 16, sy: 64 });

    // 액세서리가 없으면 4장
    const { scene: s2, textures: t2 } = fakeScene(ALL);
    const k2 = buildLimezuCharacterTexture(s2, { ...LOOK, accessory: null });
    expect(t2.get(k2)!.draws).toHaveLength(LZ_FRAME_COUNT * 4);
    expect(k2).not.toBe(key);
  });

  it('sameAppearanceReusesTexture', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { scene, createCanvas } = fakeScene(ALL);
    const a = buildLimezuCharacterTexture(scene, LOOK);
    // 이름만 다르면 같은 텍스처
    const b = buildLimezuCharacterTexture(scene, { ...LOOK, name: '다른이름' });
    expect(b).toBe(a);
    expect(createCanvas).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(`[CHAR] texture key=${a} layers=body-02,eyes-01,outfit-06-01,hair-01-04,glasses-01 cached=false`);
    expect(log).toHaveBeenCalledWith(`[CHAR] texture key=${a} layers=body-02,eyes-01,outfit-06-01,hair-01-04,glasses-01 cached=true`);
  });

  it('fallsBackToProceduralWhenAssetMissing', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    // 헤어 이미지가 로드되지 않음
    const { scene, textures } = fakeScene(ALL.filter((id) => id !== LOOK.hair));
    expect(() => buildLimezuCharacterTexture(scene, LOOK)).toThrow(LimezuTextureError);

    const rig = createCharacterRig(scene, LOOK);
    expect(rig.kind).toBe('procedural');
    expect(rig.key).toMatch(/^char-/);
    expect(textures.has(rig.key)).toBe(true);
    expect([...textures.keys()].some((k) => k.startsWith('lz-') && !k.startsWith('lz-part-'))).toBe(false);
    expect(log).toHaveBeenCalledWith('[CHAR] fallback=procedural reason=missing-part:hair-01-04');
    // 코드 생성 프레임 크기·애니메이션
    expect(rig.frameH).toBe(20);
    expect(rig.sitFrontFrame).toBe(FRAME.sitFront);

    // manifest에 없는 id도 폴백
    const unknown = createCharacterRig(fakeScene(ALL).scene, { ...LOOK, outfit: 'outfit-zz' });
    expect(unknown.kind).toBe('procedural');
    expect(log).toHaveBeenCalledWith('[CHAR] fallback=procedural reason=unknown-part:outfit-zz');
  });

  it('limezuRigAnchorsAtFeetAndKeepsAnimationKeys', () => {
    const { scene } = fakeScene(ALL);
    const rig = createCharacterRig(scene, LOOK);
    expect(rig.kind).toBe('limezu');
    // 원점: 발 아래끝에서 10px 위 (32px 프레임 → 22/32), 발 박스 10×6은 프레임 맨 아래
    expect(rig.originY * rig.frameH).toBe(rig.frameH - ANCHOR_ABOVE_FEET);
    expect(rig.footOffset).toEqual({ x: 3, y: 26 });
    // 앉기 앞·뒷모습이 없어 idle-down/up
    expect(rig.sitFrontFrame).toBe(LZ_FRAME.idle('down', 0));
    expect(rig.sitBackFrame).toBe(LZ_FRAME.idle('up', 0));

    const created: Array<{ key: string; frames: Array<{ frame: number }> }> = [];
    const sprite = { anims: { remove: vi.fn(), create: (c: { key: string; frames: Array<{ frame: number }> }) => created.push(c) } };
    applyRigAnimations(sprite as unknown as Phaser.GameObjects.Sprite, rig);
    expect(created.map((c) => c.key).sort()).toEqual(
      ['walk-down', 'walk-left', 'walk-right', 'walk-up', 'idle-down', 'idle-left', 'idle-right', 'idle-up', 'sit-front', 'sit-back', 'react-nod', 'react-tilt'].sort(),
    );
    const frames = (key: string) => created.find((c) => c.key === key)!.frames.map((f) => f.frame);
    // 시트 방향 순서 오른쪽·위·왼쪽·아래, 2행 = walk
    expect(frames('walk-right')).toEqual([48, 49, 50, 51, 52, 53]);
    expect(frames('walk-down')).toEqual([66, 67, 68, 69, 70, 71]);
    expect(frames('idle-up')).toEqual([30, 31, 32, 33, 34, 35]);
    expect(frames('sit-front')).toEqual(frames('idle-down'));
    expect(frames('sit-back')).toEqual(frames('idle-up'));
  });
});
