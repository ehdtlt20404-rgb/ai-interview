import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '../App';
import { EventBus, TOWN_EVENTS } from '../game/EventBus';
import { REGISTRY_APPEARANCE, REGISTRY_COMPANIES, REGISTRY_SPAWN_FROM } from '../game/config/keys';
import { http, HttpResponse } from 'msw';

import { COMPANIES, companyHandlers } from '../test/companies';
import { mockGames, previewGames, townGames } from '../test/phaserMock';
import { server } from '../test/server';
import { SAMPLE_PROFILE, storeProfile } from '../test/profile';
import TownPage from './TownPage';

vi.mock('phaser', async () => (await import('../test/phaserMock')).phaserModule);

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

function renderTown(path = '/town') {
  mockGames.length = 0;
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

function renderApp(path: string) {
  mockGames.length = 0;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <LocationDisplay />
    </MemoryRouter>,
  );
}

const location = () => screen.getByTestId('location').textContent;

/** 회사 목록을 받은 뒤 게임이 만들어진다 */
async function townGame() {
  await waitFor(() => expect(mockGames).toHaveLength(1));
  return mockGames[0]!;
}

describe('TownPage', () => {
  beforeEach(() => {
    storeProfile();
    server.use(...companyHandlers);
  });

  it('townEnterNavigatesToRoomNew', async () => {
    renderTown();
    const game = await townGame();
    expect(game.registry.get(REGISTRY_COMPANIES)).toEqual(COMPANIES);
    expect(game.config.parent).toBe(screen.getByTestId('town-game'));
    expect(game.config.width).toBe(960);
    expect(game.config.height).toBe(640);

    act(() => {
      EventBus.emit(TOWN_EVENTS.interact, { companyId: 'web-backend-sme', tier: 'SME' });
    });

    // 면접실로 (빠른 모드 /?tier= 가 아님)
    await waitFor(() => expect(location()).toBe('/room/new?tier=SME'));
    // 마을을 떠나면 게임 정리
    expect(game.destroy).toHaveBeenCalledWith(true);
  });

  it('destroysGameOnUnmount', async () => {
    const view = renderTown();
    const game = await townGame();
    expect(EventBus.listenerCount(TOWN_EVENTS.interact)).toBe(1);

    view.unmount();

    expect(game.destroy).toHaveBeenCalledTimes(1);
    expect(game.destroy).toHaveBeenCalledWith(true);
    expect(EventBus.listenerCount(TOWN_EVENTS.interact)).toBe(0);
  });

  it('revisit_createsSingleGameAndSingleListener', async () => {
    const view = renderTown();
    const first = await townGame();
    view.unmount();
    renderTown();
    await townGame();

    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(mockGames).toHaveLength(1);
    expect(mockGames[0]!.destroy).not.toHaveBeenCalled();
    expect(EventBus.listenerCount(TOWN_EVENTS.interact)).toBe(1);
  });

  it('passesFromQueryAndAppearanceToGame', async () => {
    const view = renderTown('/town?from=embedded-mid');
    expect((await townGame()).registry.get(REGISTRY_SPAWN_FROM)).toBe('embedded-mid');
    expect(mockGames[0]!.registry.get(REGISTRY_APPEARANCE)).toEqual(SAMPLE_PROFILE.appearance);
    view.unmount();

    renderTown('/town');
    expect((await townGame()).registry.get(REGISTRY_SPAWN_FROM)).toBeNull();
  });

  it('opensTownWithNotReadyBuildingsWhenCatalogFails', async () => {
    server.use(http.get('*/api/companies', () => HttpResponse.json({ code: 'INTERNAL_ERROR', message: 'x' }, { status: 500 })));
    renderTown();
    expect(screen.getByText('마을 지도를 불러오는 중…')).toBeInTheDocument();
    expect((await townGame()).registry.get(REGISTRY_COMPANIES)).toBeNull();
  });

  it('townRoute_lazyLoadsPage', async () => {
    renderApp('/town');

    expect(await screen.findByTestId('town-game')).toBeInTheDocument();
    await waitFor(() => expect(townGames()).toHaveLength(1));
  });

  it('redirectsToCharacterWhenProfileMissing', async () => {
    window.localStorage.clear();
    renderApp('/town?from=SME');

    expect(await screen.findByRole('heading', { name: '내 캐릭터' })).toBeInTheDocument();
    expect(location()).toBe('/character');
    // 마을 게임은 만들지 않고, 캐릭터 미리보기만 뜬다
    expect(townGames()).toHaveLength(0);
    expect(previewGames()).toHaveLength(1);
  });

  it('corruptedProfile_stillEntersTownWithDefaults', async () => {
    window.localStorage.setItem('ai-interview.profile.v1', '{broken');
    renderApp('/town');

    expect(await screen.findByTestId('town-game')).toBeInTheDocument();
    // 게임은 회사 목록을 받은 뒤 만들어진다 (부하가 있으면 늦게 생김)
    await waitFor(() => expect(townGames()).toHaveLength(1));
    expect(townGames()[0]!.registry.get(REGISTRY_APPEARANCE)).toMatchObject({ name: '지원자', hairStyle: 'short' });
  });
});
