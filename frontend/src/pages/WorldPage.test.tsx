import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '../App';
import { COMPANY_TIERS } from '../api/types';
import { REGIONS, companiesIn, companyHandlers } from '../test/companies';
import { layoutOf } from '../test/regionLayouts';
import { mockGames, townGames } from '../test/phaserMock';
import { SAMPLE_PROFILE, storeProfile } from '../test/profile';
import { server } from '../test/server';

vi.mock('phaser', async () => (await import('../test/phaserMock')).phaserModule);

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

function renderWorld(path = '/world') {
  mockGames.length = 0;
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <LocationDisplay />
    </MemoryRouter>,
  );
  return { user };
}

const location = () => screen.getByTestId('location').textContent;
const pin = (name: string) => screen.getByRole('button', { name });
/** 대한민국 지도(world-atlas, 따로 읽는 청크)를 다 그릴 때까지 */
const mapReady = () => screen.findByTestId('region-shape-pangyo', {}, { timeout: 5000 });
const CAPITAL = ['yeouido', 'guro', 'gangnam', 'pangyo', 'giheung'];

describe('WorldPage', () => {
  beforeEach(() => {
    storeProfile();
    server.use(...companyHandlers);
  });

  it('worldHoverShowsRegionCounts', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { user } = renderWorld();
    await mapReady();
    // 지역 영역 7개
    for (const r of REGIONS) expect(pin(r.name)).toBeInTheDocument();
    expect(screen.queryByTestId('region-card')).not.toBeInTheDocument();

    for (const id of ['pangyo', 'giheung', 'busan']) {
      const region = REGIONS.find((r) => r.id === id)!;
      await user.hover(pin(region.name));
      const card = screen.getByTestId('region-card');
      expect(within(card).getByRole('heading', { name: region.name })).toBeInTheDocument();
      expect(card).toHaveTextContent(region.description);
      for (const label of region.specialtyLabels) {
        expect(within(within(card).getByRole('list', { name: '특화 분야' })).getByText(label)).toBeInTheDocument();
      }
      // 카드의 회사 수 = 카탈로그 = 그 지역 마을의 건물 수
      const companies = companiesIn(id);
      const buildings = layoutOf(id).buildings;
      expect(within(card).getByTestId('region-total')).toHaveTextContent(String(companies.length));
      expect(buildings).toHaveLength(companies.length);
      for (const tier of COMPANY_TIERS) {
        const n = companies.filter((c) => c.tier === tier).length;
        expect(within(card).getByTestId(`tier-${tier}`), `${id} ${tier}`).toHaveTextContent(new RegExp(`${n}$`));
        expect(buildings.filter((b) => b.tier === tier)).toHaveLength(n);
      }
      // 분야별 수 (많은 순)
      const domains = within(within(card).getByRole('list', { name: '분야별 회사 수' })).getAllByRole('listitem');
      expect(domains.map((d) => d.textContent)).toEqual(region.domainCounts.map((d) => `${d.label} ${d.count}`));
      // 마우스만 올렸을 때는 출발 버튼이 없다
      expect(within(card).queryByRole('button', { name: '이 지역으로 출발' })).not.toBeInTheDocument();
      expect(log).toHaveBeenCalledWith(`[WORLD] hover region=${id} companies=${companies.length}`);
    }
    // 지역별 특화가 다르다: 판교는 웹 백엔드·게임, 기흥은 임베디드 중심
    const top = (id: string) => REGIONS.find((r) => r.id === id)!.domainCounts[0]!.domain;
    expect(top('giheung')).toBe('EMBEDDED');
    expect(top('pangyo')).not.toBe('EMBEDDED');

    // 지도 밖으로 나가면 카드가 비어 있다
    await user.unhover(screen.getByTestId('world-map'));
    log.mockRestore();
  });

  it('clickPinFixesCardAndDepartsToRegionTown', async () => {
    const { user } = renderWorld();
    await mapReady();
    await user.click(pin('기흥·동탄'));
    expect(pin('기흥·동탄')).toHaveAttribute('aria-pressed', 'true');
    // 다른 핀에 마우스를 올리면 그 지역을 보여 주고, 지도 밖으로 나가면 고른 지역으로 돌아온다
    await user.hover(pin('부산 센텀'));
    expect(screen.getByRole('heading', { name: '부산 센텀' })).toBeInTheDocument();
    await user.unhover(screen.getByTestId('world-map'));
    const card = screen.getByTestId('region-card');
    expect(within(card).getByRole('heading', { name: '기흥·동탄' })).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: '이 지역으로 출발' }));
    await waitFor(() => expect(location()).toBe('/town/giheung'));
    await waitFor(() => expect(townGames()).toHaveLength(1));
  });

  it('marksCurrentRegionFromBusStop', async () => {
    renderWorld('/world?from=gangnam');
    await mapReady();
    expect(pin('강남·역삼')).toHaveAttribute('data-current', 'true');
    expect(pin('판교')).toHaveAttribute('data-current', 'false');
    const card = screen.getByTestId('region-card');
    expect(card).toHaveTextContent('지금 지역');
    expect(within(card).getByRole('heading', { name: '강남·역삼' })).toBeInTheDocument();
  });

  it('worldHighlightsCurrentRegion', async () => {
    // 상단 메뉴로 오면 ?from= 없이 마지막 지역이 지금 지역
    storeProfile({ ...SAMPLE_PROFILE, lastRegionId: 'daedeok' });
    const { user } = renderWorld('/world');
    await mapReady();
    expect(pin('대덕')).toHaveAttribute('data-current', 'true');
    expect(screen.getByTestId('region-card')).toHaveTextContent('지금 지역');
    // [현재 지역으로 돌아가기] → 그 마을
    await user.click(screen.getByRole('button', { name: '현재 지역으로 돌아가기' }));
    await waitFor(() => expect(location()).toBe('/town/daedeok'));
  });

  it('noReturnButtonWithoutCurrentRegion', async () => {
    renderWorld('/world');
    await mapReady();
    expect(screen.queryByRole('button', { name: '현재 지역으로 돌아가기' })).not.toBeInTheDocument();
  });

  it('worldMapRendersSevenRegionShapes', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    renderWorld();
    await mapReady();
    const shapes = screen.getAllByTestId(/^region-shape-/);
    expect(shapes.map((s) => s.getAttribute('data-testid')!.replace('region-shape-', '')).sort()).toEqual(REGIONS.map((r) => r.id).sort());
    // 도형마다 실제 영역(원 또는 보로노이 칸 path)이 있고 지역 이름이 접근 이름
    for (const r of REGIONS) {
      const shape = screen.getByTestId(`region-shape-${r.id}`);
      expect(shape).toHaveAttribute('aria-label', r.name);
      const area = shape.querySelector('circle, path')!;
      expect(area, r.id).not.toBeNull();
      if (area.tagName === 'path') expect(area.getAttribute('d')!.length, r.id).toBeGreaterThan(10);
      else expect(Number(area.getAttribute('r')), r.id).toBeGreaterThan(3);
    }
    // 대한민국 윤곽 (world-atlas 410)
    const land = screen.getByTestId('world-map').querySelector('svg path')!;
    expect(land.getAttribute('d')!.length).toBeGreaterThan(1000);
    expect(log).toHaveBeenCalledWith('[WORLD] projection ok regions=7 inset=5');
    log.mockRestore();
  });

  it('capitalInsetContainsFiveRegions', async () => {
    const { user } = renderWorld();
    await mapReady();
    const inset = screen.getByTestId('capital-inset');
    const cells = within(inset).getAllByTestId(/^region-shape-/);
    expect(cells.map((c) => c.getAttribute('data-testid')!.replace('region-shape-', '')).sort()).toEqual([...CAPITAL].sort());
    expect(inset).toHaveTextContent('수도권 확대');
    // 본 지도에는 수도권 묶음 하나 + 확대 표시, 대덕·부산은 본 지도
    const group = screen.getByTestId('capital-group');
    expect(group).toHaveTextContent('확대');
    expect(within(group).queryAllByRole('button')).toHaveLength(0);
    for (const id of ['daedeok', 'busan']) expect(inset.contains(screen.getByTestId(`region-shape-${id}`))).toBe(false);
    // 확대 지도의 칸도 눌러서 고른다
    await user.click(within(inset).getByRole('button', { name: '여의도' }));
    expect(within(screen.getByTestId('region-card')).getByRole('button', { name: '이 지역으로 출발' })).toBeInTheDocument();
  });

  it('lockedAreaShowsComingSoon', async () => {
    const { user } = renderWorld();
    await mapReady();
    const locked = screen.getAllByRole('img', { name: /준비 중$/ });
    expect(locked.length).toBeGreaterThanOrEqual(3);
    // 잠긴 지역은 버튼이 아니다 → 눌러도 카드가 생기지 않는다
    expect(screen.queryByRole('button', { name: /준비 중/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    await user.hover(screen.getByTestId('locked-gangwon'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('강원 · 준비 중');
    await user.click(screen.getByTestId('locked-gangwon'));
    expect(screen.queryByTestId('region-card')).not.toBeInTheDocument();
    await user.unhover(screen.getByTestId('locked-gangwon'));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('redirectsToCharacterWithoutProfile', async () => {
    window.localStorage.clear();
    renderWorld();
    await waitFor(() => expect(location()).toBe('/character'));
  });
});
