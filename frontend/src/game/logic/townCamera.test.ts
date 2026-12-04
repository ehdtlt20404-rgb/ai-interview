import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_APPEARANCE, type CharacterAppearance } from '../character/CharacterAppearance';
import { ensureCharacterTexture } from '../character/ensureCharacterTexture';
import { DEPTH, characterDepth } from '../config/depth';
import { layoutOf } from '../../test/regionLayouts';
import { MAP_HEIGHT, MAP_WIDTH } from '../config/world';

const DEFAULT_SPAWN = layoutOf('pangyo').spawn;
import { LAYER_DEPTH } from '../maps/buildTownTilemap';
import { CameraFollow, FOLLOW_LERP, minimapIgnoreList, type FollowCamera } from './townCamera';
import { townZoomFor } from './viewport';

vi.mock('phaser', async () => (await import('../../test/phaserMock')).phaserModule);

/** Phaser 카메라처럼 추적 대상을 _follow에 두고, 매 프레임 대상을 화면 가운데로 (경계 안으로) 맞추는 가짜 */
class FakeCamera implements FollowCamera {
  _follow: object | null = null;
  scrollX = 0;
  scrollY = 0;
  width = 0;
  height = 0;
  zoom = 1;
  bounds = { x: 0, y: 0, width: 0, height: 0 };
  startFollow = vi.fn((target: object) => {
    this._follow = target;
  });
  setSize = vi.fn((w: number, h: number) => {
    this.width = w;
    this.height = h;
  });
  setZoom = vi.fn((z: number) => {
    this.zoom = z;
  });
  setBounds = vi.fn((x: number, y: number, width: number, height: number) => {
    this.bounds = { x, y, width, height };
  });
  centerOn = vi.fn();
  setScroll = vi.fn();
  stopFollow() {
    this._follow = null;
  }
  /** lerp 없이 한 번에 따라간 위치 (보이는 영역 = 크기 / 줌) */
  frame() {
    const t = this._follow as { x: number; y: number } | null;
    if (!t) return;
    const vw = this.width / this.zoom;
    const vh = this.height / this.zoom;
    this.scrollX = Math.min(Math.max(t.x - vw / 2, 0), this.bounds.width - vw);
    this.scrollY = Math.min(Math.max(t.y - vh / 2, 0), this.bounds.height - vh);
  }
  /** 플레이어가 보이는 영역 가운데(±1타일 = 48px) 안에 있는가 */
  showsAtCenter(p: { x: number; y: number }) {
    const vw = this.width / this.zoom;
    const vh = this.height / this.zoom;
    return Math.abs(p.x - (this.scrollX + vw / 2)) <= 48 && Math.abs(p.y - (this.scrollY + vh / 2)) <= 48;
  }
}

const WORLD = { width: MAP_WIDTH, height: MAP_HEIGHT };

describe('town camera', () => {
  it('cameraFollowsPlayerAfterCreate', () => {
    const cam = new FakeCamera();
    const player = { x: DEFAULT_SPAWN.x, y: DEFAULT_SPAWN.y };
    const follow = new CameraFollow(cam, player);

    expect(follow.follow()).toBe(true);
    expect(cam.startFollow).toHaveBeenCalledWith(player, true, FOLLOW_LERP, FOLLOW_LERP);
    expect(FOLLOW_LERP).toBe(0.1);

    // 첫 진입: 1280×744 화면에서 플레이어가 가운데에 보인다
    follow.resize(1280, 744, townZoomFor(1280, 744), WORLD);
    cam.frame();
    expect(cam.showsAtCenter(player)).toBe(true);
  });

  it('cameraKeepsFollowingAfterResize', () => {
    const cam = new FakeCamera();
    const player = { x: DEFAULT_SPAWN.x, y: DEFAULT_SPAWN.y };
    const follow = new CameraFollow(cam, player);
    follow.follow();

    for (const [w, h] of [
      [1920, 1024],
      [900, 544],
      [2560, 1344],
      [1280, 744],
    ] as const) {
      expect(follow.resize(w, h, townZoomFor(w, h), WORLD)).toBe(true);
      expect(cam.width).toBe(w);
      expect(cam.zoom).toBe(townZoomFor(w, h));
      expect(cam.bounds).toEqual({ x: 0, y: 0, ...WORLD });
      cam.frame();
      expect(cam.showsAtCenter(player), `${w}x${h}`).toBe(true);
    }
    // 위치는 추적이 맞춘다: 리사이즈에서 centerOn·setScroll을 부르지 않는다
    expect(cam.centerOn).not.toHaveBeenCalled();
    expect(cam.setScroll).not.toHaveBeenCalled();

    // 추적이 풀려 있으면 다음 리사이즈에서 다시 건다
    cam.stopFollow();
    expect(follow.following).toBe(false);
    expect(follow.resize(1024, 640, 1, WORLD)).toBe(true);
    expect(cam._follow).toBe(player);
    expect(cam.startFollow).toHaveBeenCalledTimes(2);

    // 이동해도 계속 따라간다 (모서리 근처에서도 경계 안에서 보임)
    player.x = 600;
    player.y = 3000;
    cam.frame();
    expect(player.x - cam.scrollX).toBeGreaterThan(0);
    expect(player.y - cam.scrollY).toBeLessThan(640);
  });

  it('minimapIgnoreListExcludesPlayer', () => {
    const player = { name: 'player' };
    const hudText = { name: 'hud-text' };
    const hudPanel = { name: 'hud-panel' };

    // 실수로 플레이어가 섞여 들어와도 미니맵 ignore 목록에는 남지 않는다
    const list = minimapIgnoreList([hudText, player, hudPanel], player);
    expect(list).toEqual([hudText, hudPanel]);
    expect(list).not.toContain(player);
    // 지금 마을은 HUD가 React라 목록이 비어 있다 (main 카메라에는 ignore를 걸지 않음)
    expect(minimapIgnoreList([], player)).toEqual([]);
  });

  it('playerDepthBetweenGroundAndAboveLayer', () => {
    const below = Math.max(LAYER_DEPTH.ground, LAYER_DEPTH.deco, LAYER_DEPTH.objects, LAYER_DEPTH.detail);
    expect(LAYER_DEPTH.ground).toBe(0);
    expect(LAYER_DEPTH.deco).toBe(1);
    expect(LAYER_DEPTH.above).toBe(10_000);
    // 맵 어디에 서 있어도 (발 y 0 ~ 맵 높이) 바닥 레이어 위, above·간판·디버그·HUD 아래
    for (const footY of [0, DEFAULT_SPAWN.y, MAP_HEIGHT]) {
      const d = characterDepth(footY);
      expect(d).toBeGreaterThan(below);
      expect(d).toBeLessThan(LAYER_DEPTH.above);
    }
    expect(characterDepth(MAP_HEIGHT)).toBe(100 + 3744);
    expect(DEPTH.above).toBeLessThan(DEPTH.sign);
    expect(DEPTH.label).toBeLessThan(DEPTH.debug);
    expect(DEPTH.debug).toBe(20_000);
    expect(DEPTH.hud).toBe(30_000);
    // 발이 아래(y가 큼)인 캐릭터가 앞
    expect(characterDepth(500)).toBeGreaterThan(characterDepth(499));
  });

  it('fallsBackToDefaultTextureWhenMissing', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const made = new Map<string, number>();
    const scene = {
      textures: {
        exists: (key: string) => made.has(key),
        get: (key: string) => ({ frameTotal: made.get(key) ?? 0 }),
      },
    } as unknown as Parameters<typeof ensureCharacterTexture>[0];
    const mine: CharacterAppearance = { ...DEFAULT_APPEARANCE, name: '동이', hairColor: '#5A3A22' };

    // 내 외형은 텍스처가 만들어지지 않고(키만 반환), 기본 외형은 정상
    const build = vi.fn((_s: unknown, a: CharacterAppearance) => {
      if (a === DEFAULT_APPEARANCE) {
        made.set('char-default', 30);
        return 'char-default';
      }
      return 'char-mine';
    });
    expect(ensureCharacterTexture(scene, mine, build)).toBe('char-default');
    expect(build).toHaveBeenCalledTimes(2);
    expect(log.mock.calls.some(([m]) => String(m).startsWith('[CHAR] texture missing'))).toBe(true);

    // 만들다 예외가 나도 기본 외형으로
    const throwing = vi.fn((_s: unknown, a: CharacterAppearance) => {
      if (a !== DEFAULT_APPEARANCE) throw new Error('canvas texture failed');
      return 'char-default';
    });
    expect(ensureCharacterTexture(scene, mine, throwing)).toBe('char-default');

    // 정상이면 그대로
    made.set('char-mine', 30);
    expect(ensureCharacterTexture(scene, mine, build)).toBe('char-mine');
    log.mockRestore();
  });
});
