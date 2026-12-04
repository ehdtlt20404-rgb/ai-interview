import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '../App';
import { EventBus, TOWN_EVENTS } from '../game/EventBus';
import { REGISTRY_SPAWN_FROM } from '../game/config/keys';
import TownPage from './TownPage';

/** 생성된 가짜 Phaser.Game 목록 */
const mock = vi.hoisted(() => ({
  games: [] as Array<{ config: Record<string, unknown>; destroy: ReturnType<typeof vi.fn> }>,
}));

vi.mock('phaser', () => {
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
  class Scene {}
  class Game {
    config: Record<string, unknown>;
    destroy = vi.fn();
    constructor(config: Record<string, unknown>) {
      this.config = config;
      mock.games.push(this);
    }
  }
  return {
    AUTO: 0,
    Scale: { FIT: 3, CENTER_HORIZONTALLY: 2 },
    Scene,
    Game,
    Events: { EventEmitter },
    Input: { Keyboard: { KeyCodes: {}, JustDown: () => false } },
  };
});

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

function renderTown(path = '/town') {
  mock.games.length = 0;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/town" element={<TownPage />} />
        <Route path="*" element={<p>other page</p>} />
      </Routes>
      <LocationDisplay />
    </MemoryRouter>,
  );
}

/** preBoot 콜백이 registry에 넣는 ?from= 값 */
function spawnFromOf(game: (typeof mock.games)[number]): unknown {
  const set = vi.fn();
  const callbacks = game.config.callbacks as { preBoot: (g: unknown) => void };
  callbacks.preBoot({ registry: { set } });
  expect(set).toHaveBeenCalledTimes(1);
  expect(set.mock.calls[0]?.[0]).toBe(REGISTRY_SPAWN_FROM);
  return set.mock.calls[0]?.[1];
}

const location = () => screen.getByTestId('location').textContent;

describe('TownPage', () => {
  it('navigatesToSetupWithTierOnEnterBuilding', async () => {
    renderTown();
    expect(mock.games).toHaveLength(1);
    const game = mock.games[0]!;
    expect(game.config.parent).toBe(screen.getByTestId('town-game'));
    expect(game.config.width).toBe(960);
    expect(game.config.height).toBe(640);

    act(() => {
      EventBus.emit(TOWN_EVENTS.enterBuilding, { tier: 'SME' });
    });

    await waitFor(() => expect(location()).toBe('/?tier=SME'));
    // 마을을 떠나면 게임 정리
    expect(game.destroy).toHaveBeenCalledWith(true);
  });

  it('destroysGameOnUnmount', () => {
    const view = renderTown();
    const game = mock.games[0]!;
    expect(EventBus.listenerCount(TOWN_EVENTS.enterBuilding)).toBe(1);

    view.unmount();

    expect(game.destroy).toHaveBeenCalledTimes(1);
    expect(game.destroy).toHaveBeenCalledWith(true);
    expect(EventBus.listenerCount(TOWN_EVENTS.enterBuilding)).toBe(0);
  });

  it('revisit_createsSingleGameAndSingleListener', () => {
    renderTown().unmount();
    const first = mock.games[0]!;
    renderTown();

    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(mock.games).toHaveLength(1);
    expect(mock.games[0]!.destroy).not.toHaveBeenCalled();
    expect(EventBus.listenerCount(TOWN_EVENTS.enterBuilding)).toBe(1);
  });

  it('passesFromQueryToSpawn', () => {
    renderTown('/town?from=MID').unmount();
    expect(spawnFromOf(mock.games[0]!)).toBe('MID');

    renderTown('/town');
    expect(spawnFromOf(mock.games[0]!)).toBeNull();
  });

  it('townRoute_lazyLoadsPage', async () => {
    mock.games.length = 0;
    render(
      <MemoryRouter initialEntries={['/town']}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('town-game')).toBeInTheDocument();
    expect(mock.games).toHaveLength(1);
  });
});
