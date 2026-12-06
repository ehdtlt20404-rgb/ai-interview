import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BarChart, Donut, EMPTY_TEXT, HBarChart, Histogram } from '.';

const buckets = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i === 9 ? 100 : i * 10 + 9, count: i % 3 }));

describe('admin charts', () => {
  it('histogramRendersTenBuckets', () => {
    render(<Histogram buckets={buckets} passScore={70} title="점수 분포" />);
    const bars = screen.getAllByTestId('histogram-bucket');
    expect(bars).toHaveLength(10);
    // 0건 칸도 값 글자 "0"을 보인다
    expect(within(bars[0]!).getByTestId('value-label')).toHaveTextContent('0');
    expect(within(bars[1]!).getByTestId('value-label')).toHaveTextContent('1');
    expect(screen.getByTestId('pass-line')).toBeInTheDocument();
    expect(screen.getByText('합격선 70')).toBeInTheDocument();
    // 호버 툴팁
    fireEvent.mouseEnter(bars[9]!);
    expect(screen.getByRole('tooltip')).toHaveTextContent('90~100점: 0건');
    fireEvent.mouseLeave(bars[9]!);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('donutShowsPercentLabels', () => {
    render(
      <Donut
        title="답변 레벨"
        slices={[
          { label: 'L0', value: 1, color: 'var(--level-0)' },
          { label: 'L1', value: 2, color: 'var(--level-1)' },
          { label: 'L2', value: 1, color: 'var(--level-2)' },
          { label: 'L3', value: 0, color: 'var(--level-3)' },
        ]}
      />,
    );
    const labels = screen.getAllByTestId('value-label').map((el) => el.textContent);
    expect(labels).toEqual(['L0 1건 · 25%', 'L1 2건 · 50%', 'L2 1건 · 25%', 'L3 0건 · 0%']);
    // 0건 조각은 그리지 않는다
    const slices = screen.getAllByTestId('donut-slice');
    expect(slices).toHaveLength(3);
    fireEvent.focus(slices[1]!);
    expect(screen.getByRole('tooltip')).toHaveTextContent('L1: 2건 (50%)');
  });

  it('chartsHaveValueLabels', () => {
    render(
      <>
        <BarChart
          title="일별"
          series={[
            { name: '완료', color: 'var(--c-success)' },
            { name: '진행 중', color: 'var(--c-violet)' },
          ]}
          data={[
            { label: '12-01', values: [2, 1] },
            { label: '12-02', values: [0, 0] },
            { label: '12-03', values: [0, 4] },
          ]}
        />
        <HBarChart
          title="지역별"
          data={[
            { key: 'pangyo', label: '판교', value: 3, valueText: '3건 · 평균 72점' },
            { key: 'guro', label: '구로', value: 0 },
          ]}
        />
      </>,
    );
    const bar = screen.getByRole('img', { name: '일별' });
    // 합계가 있는 막대만 값 글자 (빈 날은 막대도 글자도 없음)
    expect(within(bar).getAllByTestId('value-label').map((el) => el.textContent)).toEqual(['3', '4']);
    expect(screen.getByText('완료')).toBeInTheDocument(); // 범례
    fireEvent.mouseEnter(within(bar).getAllByTestId('bar')[0]!);
    expect(screen.getByRole('tooltip')).toHaveTextContent('12-01: 완료 2, 진행 중 1');

    const hbar = screen.getByRole('img', { name: '지역별' });
    expect(within(hbar).getAllByTestId('value-label').map((el) => el.textContent)).toEqual(['3건 · 평균 72점', '0']);
  });

  it('emptyStateShown', () => {
    render(
      <>
        <Histogram buckets={buckets.map((b) => ({ ...b, count: 0 }))} passScore={70} title="h" />
        <Donut slices={[]} title="d" />
        <BarChart data={[{ label: 'x', values: [0] }]} series={[{ name: 'a', color: 'red' }]} title="b" />
        <HBarChart data={[]} title="hb" />
      </>,
    );
    expect(screen.getAllByText(EMPTY_TEXT)).toHaveLength(4);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
