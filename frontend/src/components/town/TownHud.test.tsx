import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { districtByKey } from '../../game/maps/districts';
import { BUILDINGS } from '../../game/maps/townLayout';
import { COMPANIES } from '../../test/companies';
import { Minimap } from './TownHud';

// 미니맵 실제 크기: 96×66 타일을 2px씩 (jsdom은 레이아웃이 없어 크기를 정해 준다)
const PX = 2;
const at = (tileX: number, tileY: number) => ({ clientX: 10 + (tileX + 0.5) * PX, clientY: 20 + (tileY + 0.5) * PX });

function renderMinimap() {
  const companies = new Map(COMPANIES.map((c) => [c.id, c]));
  render(<Minimap position={{ x: 2304, y: 1800 }} nearId={null} companies={companies} />);
  const svg = screen.getByTestId('minimap-svg');
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
    left: 10,
    top: 20,
    width: 96 * PX,
    height: 66 * PX,
    x: 10,
    y: 20,
    right: 10 + 96 * PX,
    bottom: 20 + 66 * PX,
    toJSON: () => ({}),
  });
  return svg;
}

describe('Minimap', () => {
  it('minimapTooltipShowsDistrictAndCounts', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const svg = renderMinimap();
    expect(screen.queryByTestId('minimap-tooltip')).not.toBeInTheDocument();

    // 지구 빈 자리: 지구명 · 분야 · 규모별 회사 수
    const d = districtByKey('DATA_AI');
    const empty = { x: d.rect.tileX, y: d.rect.tileY }; // 둘레 인도 (건물 없음)
    fireEvent.mouseMove(svg, at(empty.x, empty.y));
    const tip = screen.getByTestId('minimap-tooltip');
    expect(tip).toHaveTextContent('데이터·AI 지구');
    expect(tip).toHaveTextContent('데이터·AI');
    expect(tip).toHaveTextContent('중소 1 · 중견 1 · 대기업 1');
    expect(log).toHaveBeenCalledWith('[MINIMAP] hover district=데이터·AI 지구 companies=3');

    // 스타트업·SI 거리
    const st = districtByKey('STARTUP_SI');
    fireEvent.mouseMove(svg, at(st.rect.tileX, st.rect.tileY));
    expect(screen.getByTestId('minimap-tooltip')).toHaveTextContent('스타트업 3 · SI 2');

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
});
