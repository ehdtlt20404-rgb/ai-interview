import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { App, AppRoutes } from '../App';
import { EventBus, TOWN_EVENTS } from '../game/EventBus';
import { REGISTRY_APPEARANCE, REGISTRY_COMPANIES, REGISTRY_LAYOUT, REGISTRY_SPAWN_FROM } from '../game/config/keys';
import type { TownLayout } from '../game/maps/townLayout';
import { toProceduralLook } from '../game/character/limezu/proceduralLook';
import { loadProfile } from '../game/profile/profileStorage';
import { http, HttpResponse } from 'msw';

import { COMPANIES, companiesIn, companyHandlers } from '../test/companies';
import { mockGames, previewGames, townGames } from '../test/phaserMock';
import { server } from '../test/server';
import { SAMPLE_PROFILE, storeProfile } from '../test/profile';
import TownPage, { LegacyTownRedirect } from './TownPage';

vi.mock('phaser', async () => (await import('../test/phaserMock')).phaserModule);

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

const TOWN = '/town/pangyo';

function renderTown(path = TOWN) {
  mockGames.length = 0;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/town" element={<LegacyTownRedirect />} />
        <Route path="/town/:regionId" element={<TownPage />} />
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

  it('doorHintShowsTierBadgeAndRequiredSkills', async () => {
    renderTown();
    await townGame();
    act(() => {
      EventBus.emit(TOWN_EVENTS.near, { companyId: 'web-backend-mid', screenX: 400, screenY: 220 });
    });
    const hint = screen.getByTestId('door-hint');
    const company = COMPANIES.find((c) => c.id === 'web-backend-mid')!;
    // 1줄: 회사명 + 규모 배지
    expect(within(hint).getByText(company.name)).toBeInTheDocument();
    expect(within(hint).getByText('중견')).toHaveAttribute('data-tier', 'MID');
    // 2줄: 분야 · 필수 스택 최대 4개 (내 스택과 겹치면 표시)
    expect(within(hint).getByText(company.domainLabel)).toBeInTheDocument();
    const chips = within(within(hint).getByRole('list', { name: '필수 스택' })).getAllByRole('listitem');
    expect(chips).toHaveLength(Math.min(4, company.requiredSkills.length));
    expect(chips.map((c) => c.textContent)).toEqual(
      company.requiredSkills.slice(0, 4).map((s) => (SAMPLE_PROFILE.applicant.skills.some((m) => m.toLowerCase() === s.toLowerCase()) ? `✓${s}` : s)),
    );
    expect(chips.find((c) => c.textContent === '✓Java')).toHaveAttribute('data-matched', 'true');
    // 3줄: E는 채용공고 보기
    expect(hint).toHaveTextContent('E 채용공고 보기');
    expect(hint).toHaveStyle({ left: '400px', top: '220px' });
  });

  it('pressingEOpensPostingCardNotRoom', async () => {
    renderTown();
    const game = await townGame();
    const paused: unknown[] = [];
    const onPause = (p: unknown) => paused.push(p);
    EventBus.on(TOWN_EVENTS.pause, onPause);
    act(() => {
      EventBus.emit(TOWN_EVENTS.near, { companyId: 'web-backend-sme', screenX: 300, screenY: 200 });
      EventBus.emit(TOWN_EVENTS.interact, { companyId: 'web-backend-sme', tier: 'SME' });
    });

    // 면접실로 가지 않고 카드만 열린다
    const card = screen.getByRole('dialog', { name: '코드나무소프트' });
    expect(location()).toBe(TOWN);
    expect(game.destroy).not.toHaveBeenCalled();
    // 카드: 소개·직무·필수 요건·우대·스택 일치도·면접관 수·꼬리질문 강도·합격 기준
    const company = COMPANIES.find((c) => c.id === 'web-backend-sme')!;
    expect(card).toHaveTextContent(company.description);
    expect(card).toHaveTextContent(company.role);
    expect(within(card).getByRole('list', { name: '필수 요건' })).toHaveTextContent(company.requirements[0]!);
    expect(within(card).getByRole('list', { name: '우대 사항' })).toHaveTextContent(company.preferred[0]!);
    expect(within(card).getByTestId('skill-match')).toHaveTextContent(`2/${company.requiredSkills.length} 일치`);
    expect(card).toHaveTextContent('면접관2명');
    expect(card).toHaveTextContent('꼬리질문 최대 1개');
    expect(card).toHaveTextContent('합격 기준70점');
    // 카드가 열린 동안 마을은 멈추고 말풍선은 숨긴다
    expect(paused).toContainEqual({ paused: true });
    expect(screen.queryByTestId('door-hint')).not.toBeInTheDocument();
    // 면접관 수·꼬리질문은 규모별로 다르다
    expect(card).toHaveTextContent('중소기업');

    // [닫기] → 다시 움직일 수 있다
    await userEvent.click(within(card).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(paused[paused.length - 1]).toEqual({ paused: false });
    expect(location()).toBe(TOWN);
    EventBus.off(TOWN_EVENTS.pause, onPause);
  });

  it('startInterviewOnlyFromCardButton', async () => {
    renderTown();
    const game = await townGame();
    // 카탈로그에 없는 건물("준비 중")은 카드도 없고 이동도 없다
    act(() => {
      EventBus.emit(TOWN_EVENTS.interact, { companyId: 'no-such-company', tier: 'SME' });
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(location()).toBe(TOWN);

    act(() => {
      EventBus.emit(TOWN_EVENTS.interact, { companyId: 'data-ai-large', tier: 'LARGE' });
    });
    const card = screen.getByRole('dialog');
    // 포커스는 [면접 보기], Esc는 닫기
    expect(within(card).getByRole('button', { name: '면접 보기' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(location()).toBe(TOWN);

    act(() => {
      EventBus.emit(TOWN_EVENTS.interact, { companyId: 'data-ai-large', tier: 'LARGE' });
    });
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '면접 보기' }));
    // 면접실로 (회사 id 포함 → 서버가 채용공고로 질문을 만든다)
    await waitFor(() => expect(location()).toBe('/room/new?tier=LARGE&company=data-ai-large'));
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
    const view = renderTown(`${TOWN}?from=game-mid`);
    expect((await townGame()).registry.get(REGISTRY_SPAWN_FROM)).toBe('game-mid');
    // 6-B(4) 임시: 마을은 아직 코드 생성 캐릭터 → v2를 코드 생성 외형으로 바꿔 넘긴다 (5에서 v2 그대로)
    expect(mockGames[0]!.registry.get(REGISTRY_APPEARANCE)).toEqual(toProceduralLook(SAMPLE_PROFILE.appearance));
    view.unmount();

    renderTown(TOWN);
    expect((await townGame()).registry.get(REGISTRY_SPAWN_FROM)).toBeNull();
  });

  it('showsRetryWhenCatalogFails', async () => {
    // 마을 배치가 그 지역 회사로 정해지므로, 목록을 못 받으면 마을 대신 다시 시도
    let fail = true;
    server.use(
      http.get('*/api/companies', () =>
        fail ? HttpResponse.json({ code: 'INTERNAL_ERROR', message: 'x' }, { status: 500 }) : HttpResponse.json(companiesIn('pangyo')),
      ),
    );
    renderTown();
    expect(screen.getByText('마을 지도를 불러오는 중…')).toBeInTheDocument();
    const alert = await screen.findByRole('alert', {}, { timeout: 5000 });
    expect(alert).toHaveTextContent('마을 정보를 불러오지 못했어요');
    expect(mockGames).toHaveLength(0);
    fail = false;
    await userEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));
    expect((await townGame()).registry.get(REGISTRY_COMPANIES)).toEqual(companiesIn('pangyo'));
  });

  it('unknownRegionGoesToWorld', async () => {
    renderTown('/town/atlantis');
    await waitFor(() => expect(location()).toBe('/world'));
    expect(mockGames).toHaveLength(0);
  });

  it('legacyTownRouteRedirectsToLastRegion', async () => {
    // 고른 지역이 없으면 지역 선택으로
    renderTown('/town?from=SME').unmount();
    expect(loadProfile().profile.lastRegionId).toBeNull();
    const first = renderTown('/town?from=SME');
    await waitFor(() => expect(location()).toBe('/world'));
    first.unmount();
    // 지역 마을에 한 번 들어가면 마지막 지역으로 기억 → /town은 그 마을로 (?from= 복귀 유지)
    const guro = renderTown('/town/guro');
    await townGame();
    expect(loadProfile().profile.lastRegionId).toBe('guro');
    guro.unmount();
    renderTown('/town?from=si-mid');
    await waitFor(() => expect(location()).toBe('/town/guro?from=si-mid'));
    expect((await townGame()).registry.get(REGISTRY_SPAWN_FROM)).toBe('si-mid');
  });

  it('navAndHudLinkToWorld', async () => {
    mockGames.length = 0;
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[TOWN]}>
        <App />
        <LocationDisplay />
      </MemoryRouter>,
    );
    await townGame();
    // 상단 메뉴: 마을 다음 "지역 선택"
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    expect(within(nav).getByRole('link', { name: '지역 선택' })).toHaveAttribute('href', '/world');
    // 왼쪽 위 HUD: 지역명 옆 [지역 이동] → 월드맵에 지금 지역 표시
    const panel = screen.getByRole('region', { name: '내 캐릭터' });
    expect(panel).toHaveTextContent('판교');
    await user.click(within(panel).getByRole('link', { name: '지역 이동' }));
    await waitFor(() => expect(location()).toBe('/world?from=pangyo'));
    expect(await screen.findByTestId('world-map')).toBeInTheDocument();
    // 메뉴로 다시 와도(?from 없이) 마지막 지역이 지금 지역
    await user.click(within(nav).getByRole('link', { name: '지역 선택' }));
    await waitFor(() => expect(location()).toBe('/world'));
    expect(await screen.findByRole('button', { name: '현재 지역으로 돌아가기' })).toBeInTheDocument();
  });

  it('busStopReturnsToWorld', async () => {
    renderTown();
    const game = await townGame();
    act(() => {
      EventBus.emit(TOWN_EVENTS.busNear, { screenX: 320, screenY: 240 });
    });
    expect(screen.getByTestId('bus-hint')).toHaveTextContent('E');
    act(() => {
      EventBus.emit(TOWN_EVENTS.busFar);
    });
    expect(screen.queryByTestId('bus-hint')).not.toBeInTheDocument();
    act(() => {
      EventBus.emit(TOWN_EVENTS.bus);
    });
    // 지역 선택으로, 지금 지역을 표시해서
    await waitFor(() => expect(location()).toBe('/world?from=pangyo'));
    expect(game.destroy).toHaveBeenCalledWith(true);
  });

  it('passesRegionLayoutToGame', async () => {
    renderTown('/town/giheung');
    const layout = (await townGame()).registry.get(REGISTRY_LAYOUT) as TownLayout;
    expect(layout.regionId).toBe('giheung');
    expect(layout.buildings.map((b) => b.companyId).sort()).toEqual(companiesIn('giheung').map((c) => c.id).sort());
    expect(screen.getByTestId('town-page')).toHaveAttribute('data-region', 'giheung');
    expect(screen.getByRole('region', { name: '내 캐릭터' })).toHaveTextContent('기흥·동탄');
  });

  it('townRoute_lazyLoadsPage', async () => {
    renderApp(TOWN);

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

  it('townCanvasFillsViewportAndResizes', async () => {
    window.innerWidth = 1280;
    window.innerHeight = 800;
    renderTown();
    const game = await townGame();
    // Phaser Scale.RESIZE + 부모 100% → 창 크기를 따라간다. 페이지 제목·안내 줄은 없고 HUD로 옮겼다
    expect(game.config.scale).toMatchObject({ mode: 5, width: '100%', height: '100%' });
    expect(game.registry.get(REGISTRY_COMPANIES)).toEqual(companiesIn('pangyo'));
    expect(game.config.parent).toBe(screen.getByTestId('town-game'));
    const page = screen.getByTestId('town-page');
    expect(page).toHaveClass('page');
    expect(screen.getByTestId('town-game').parentElement).toBe(page);
    expect(screen.queryByText(/건물 문 앞에서/)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '내 캐릭터' })).toHaveTextContent('동이');
    expect(screen.getByTestId('town-hud')).toHaveAttribute('data-compact', 'false');

    // 1024×640 미만으로 줄이면 HUD도 작은 화면 배치 (카메라 줌 0.75는 씬이 같은 기준으로 맞춘다)
    act(() => {
      window.innerWidth = 900;
      window.innerHeight = 600;
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('town-hud')).toHaveAttribute('data-compact', 'true');
    act(() => {
      window.innerWidth = 1440;
      window.innerHeight = 900;
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('town-hud')).toHaveAttribute('data-compact', 'false');
  });

  it('showsHudEventsFromScene', async () => {
    renderTown();
    await townGame();
    act(() => {
      EventBus.emit(TOWN_EVENTS.district, { key: 'b0', title: '웹 백엔드 1지구' });
      EventBus.emit(TOWN_EVENTS.position, { x: 480, y: 480 });
      EventBus.emit(TOWN_EVENTS.near, { companyId: 'web-backend-sme', screenX: 300, screenY: 200 });
    });
    expect(screen.getByTestId('district-banner')).toHaveTextContent('웹 백엔드 1지구');
    expect(screen.getByTestId('minimap-player')).toHaveAttribute('cx', '10');
    const hint = screen.getByTestId('door-hint');
    expect(hint).toHaveTextContent('코드나무소프트');
    expect(hint).toHaveStyle({ left: '300px', top: '200px' });

    act(() => {
      EventBus.emit(TOWN_EVENTS.far);
    });
    expect(screen.queryByTestId('door-hint')).not.toBeInTheDocument();
  });

  it('corruptedProfile_stillEntersTownWithDefaults', async () => {
    window.localStorage.setItem('ai-interview.profile.v1', '{broken');
    renderApp(TOWN);

    expect(await screen.findByTestId('town-game')).toBeInTheDocument();
    // 게임은 회사 목록을 받은 뒤 만들어진다 (부하가 있으면 늦게 생김)
    await waitFor(() => expect(townGames()).toHaveLength(1));
    expect(townGames()[0]!.registry.get(REGISTRY_APPEARANCE)).toMatchObject({ name: '지원자', hairStyle: 'short' });
  });
});
