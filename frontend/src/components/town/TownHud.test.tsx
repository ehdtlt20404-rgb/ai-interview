import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { COMPANIES } from '../../test/companies';
import { layoutOf } from '../../test/regionLayouts';
import { Minimap } from './TownHud';

const LAYOUT = layoutOf('pangyo');
const BUILDINGS = LAYOUT.buildings;
const hoodOf = (companyId: string) => LAYOUT.neighborhoods.find((n) => n.companyIds.includes(companyId))!;

// 미니맵 실제 크기: 128×78 타일을 2px씩 (jsdom은 레이아웃이 없어 크기를 정해 준다)
const PX = 2;
const at = (tileX: number, tileY: number) => ({ clientX: 10 + (tileX + 0.5) * PX, clientY: 20 + (tileY + 0.5) * PX });

function renderMinimap() {
  const companies = new Map(COMPANIES.map((c) => [c.id, c]));
  render(<Minimap layout={LAYOUT} position={{ x: 2304, y: 1800 }} nearId={null} companies={companies} />);
  const svg = screen.getByTestId('minimap-svg');
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
    left: 10,
    top: 20,
    width: 128 * PX,
    height: 78 * PX,
    x: 10,
    y: 20,
    right: 10 + 128 * PX,
    bottom: 20 + 78 * PX,
    toJSON: () => ({}),
  });
  return svg;
}

describe('Minimap', () => {
  it('minimapTooltipShowsNeighborhoodAndCounts', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const svg = renderMinimap();
    expect(screen.queryByTestId('minimap-tooltip')).not.toBeInTheDocument();

    // 회사 문 앞 인도: 동네 이름 · 분야 · 규모별 회사 수
    const hood = hoodOf('data-ai-mid');
    const mid = BUILDINGS.find((x) => x.companyId === 'data-ai-mid')!;
    fireEvent.mouseMove(svg, at(mid.tileX, mid.tileY + mid.heightTiles));
    const tip = screen.getByTestId('minimap-tooltip');
    expect(tip).toHaveTextContent(hood.label);
    expect(tip).toHaveTextContent('데이터·AI');
    expect(log).toHaveBeenCalledWith(`[MINIMAP] hover district=${hood.label} companies=${hood.companyIds.length}`);

    // 광장
    fireEvent.mouseMove(svg, at(LAYOUT.plaza.tileX, LAYOUT.plaza.tileY));
    expect(screen.getByTestId('minimap-tooltip')).toHaveTextContent('회사 없음');

    // 건물 점: 회사명 + 규모 배지
    const b = BUILDINGS.find((x) => x.companyId === 'data-ai-mid')!;
    fireEvent.mouseMove(svg, at(b.tileX + 1, b.tileY + 1));
    const buildingTip = screen.getByTestId('minimap-tooltip');
    const company = COMPANIES.find((c) => c.id === 'data-ai-mid')!;
    expect(buildingTip).toHaveTextContent(company.name);
    expect(within(buildingTip).getByText('중견').closest('[data-tier]')).toHaveAttribute('data-tier', 'MID');

    // 클릭해도 이동하지 않는다 (툴팁만 유지, 플레이어 점 그대로)
    const dot = screen.getByTestId('minimap-player');
    const before = [dot.getAttribute('cx'), dot.getAttribute('cy')];
    fireEvent.click(svg, at(b.tileX + 1, b.tileY + 1));
    expect(screen.getByTestId('minimap-tooltip')).toHaveTextContent(company.name);
    expect([dot.getAttribute('cx'), dot.getAttribute('cy')]).toEqual(before);

    // 벗어나면 사라진다
    fireEvent.mouseLeave(svg);
    expect(screen.queryByTestId('minimap-tooltip')).not.toBeInTheDocument();
    log.mockRestore();
  });

  it('minimapDrawsTerrainRoadsAndBuildings', () => {
    renderMinimap();
    const svg = screen.getByTestId('minimap-svg');
    // 실제 지형(물·숲·언덕) 띠, 도로, 일반 건물 점이 그려진다
    expect(svg.querySelectorAll('[data-terrain]').length).toBeGreaterThan(50);
    expect(screen.getAllByTestId('minimap-road')).toHaveLength(LAYOUT.roads.length);
    expect(svg.querySelectorAll('[data-tier]').length).toBe(BUILDINGS.length);
  });
});
