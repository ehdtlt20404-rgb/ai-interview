import { vi } from 'vitest';

/**
 * phaser 대역. 테스트에서:
 *   vi.mock('phaser', async () => (await import('../test/phaserMock')).phaserModule);
 * 생성된 Game은 mockGames에 쌓인다 (config, destroy, registry 확인용).
 */
type Listener = (...args: unknown[]) => void;

class EventEmitter {
  private listeners = new Map<string, Set<Listener>>();
  on(event: string, fn: Listener) {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(fn);
    this.listeners.set(event, set);
    return this;
  }
  off(event: string, fn: Listener) {
    this.listeners.get(event)?.delete(fn);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    const set = this.listeners.get(event);
    set?.forEach((fn) => fn(...args));
    return (set?.size ?? 0) > 0;
  }
  listenerCount(event: string) {
    return this.listeners.get(event)?.size ?? 0;
  }
}

class Registry {
  values = new Map<string, unknown>();
  set = vi.fn((key: string, value: unknown) => {
    this.values.set(key, value);
  });
  get(key: string) {
    return this.values.get(key);
  }
}

export interface MockGame {
  config: Record<string, unknown>;
  registry: Registry;
  destroy: ReturnType<typeof vi.fn>;
}

export const mockGames: MockGame[] = [];

class Game implements MockGame {
  config: Record<string, unknown>;
  registry = new Registry();
  destroy = vi.fn();
  constructor(config: Record<string, unknown>) {
    this.config = config;
    // 실제 Phaser처럼 부팅 전에 preBoot 콜백을 부른다
    const callbacks = config.callbacks as { preBoot?: (game: unknown) => void } | undefined;
    callbacks?.preBoot?.(this);
    mockGames.push(this);
  }
}

class Scene {}

export const phaserModule = {
  AUTO: 0,
  Scale: { FIT: 3, RESIZE: 5, CENTER_HORIZONTALLY: 2, Events: { RESIZE: 'resize' } },
  Scene,
  Game,
  Events: { EventEmitter },
  Input: { Keyboard: { KeyCodes: {}, JustDown: () => false } },
  Scenes: { Events: { POST_UPDATE: 'postupdate', SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
};

/** 미리보기 게임(200×240)과 마을 게임 구분 (마을은 창 크기를 따르므로 spawn 값으로 구분) */
export const townGames = () => mockGames.filter((g) => g.registry.values.has('spawnFrom'));
export const previewGames = () => mockGames.filter((g) => g.config.width === 200);
