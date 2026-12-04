import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { COMPANIES } from '../../test/companies';
import { layoutOf } from '../../test/regionLayouts';
import { Minimap } from './TownHud';

const LAYOUT = layoutOf('pangyo');
const BUILDINGS = LAYOUT.buildings;
const blockOf = (companyId: string) => LAYOUT.districts.find((d) => d.key === BUILDINGS.find((b) => b.companyId === companyId)!.district)!;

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
  it('minimapTooltipShowsDistrictAndCounts', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const svg = renderMinimap();
    expect(screen.queryByTestId('minimap-tooltip')).not.toBeInTheDocument();

    // 지구 빈 자리: 지구명 · 분야 · 규모별 회사 수
    const d = blockOf('data-ai-mid');
    const n = BUILDINGS.filter((b) => b.district === d.key).length;
    fireEvent.mouseMove(svg, at(d.rect.tileX, d.rect.tileY)); // 둘레 인도 (건물 없음)
    const tip = screen.getByTestId('minimap-tooltip');
    expect(tip).toHaveTextContent(d.label);
    expect(tip).toHaveTextContent('데이터·AI');
    expect(log).toHaveBeenCalledWith(`[MINIMAP] hover district=${d.label} companies=${n}`);

    // 광장
    const plaza = LAYOUT.districts.find((x) => x.kind === 'plaza')!;
    fireEvent.mouseMove(svg, at(plaza.rect.tileX, plaza.rect.tileY));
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
});
