import styles from './charts.module.css';
import { EmptyChart, Legend, Tooltip } from './ChartParts';
import { niceTicks } from './chartUtils';
import { useTooltip } from './useTooltip';

export interface BarSeries {
  name: string;
  color: string;
}

export interface BarDatum {
  /** x축 칸 이름 (툴팁·축) */
  label: string;
  /** series 순서대로 쌓는다 */
  values: number[];
}

/** viewBox 기본 너비: 반쪽 카드(~520px)에서 글자가 1:1에 가깝게. 넓은 카드는 width로 키운다 */
const DEFAULT_W = 520;
const H = 200;
const PAD = { top: 16, right: 8, bottom: 22, left: 32 };

/** 세로 막대 (쌓기). 막대 위에 합계 값, 툴팁에 series별 값 */
export function BarChart({
  data,
  series,
  title,
  formatValue = String,
  xLabelEvery = 1,
  width: W = DEFAULT_W,
}: {
  data: BarDatum[];
  series: BarSeries[];
  title: string;
  formatValue?: (v: number) => string;
  /** x축 라벨을 n칸마다 (30일이면 5 정도) */
  xLabelEvery?: number;
  /** viewBox 너비 (카드가 넓으면 크게 줘서 글자가 커지지 않게) */
  width?: number;
}) {
  const { tip, bind } = useTooltip();
  const totals = data.map((d) => d.values.reduce((a, b) => a + b, 0));
  if (data.length === 0 || totals.every((t) => t === 0)) return <EmptyChart />;

  const ticks = niceTicks(Math.max(...totals));
  const max = ticks[ticks.length - 1]!;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / data.length;
  const barW = Math.max(2, slot * 0.7);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;

  return (
    <div className={styles.chart}>
      <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line className={styles.grid} x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text className={styles.axisLabel} x={PAD.left - 4} y={y(t) + 3} textAnchor="end">
              {formatValue(t)}
            </text>
          </g>
        ))}
        <line className={styles.axis} x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} />
        {data.map((d, i) => {
          const x = PAD.left + slot * i + (slot - barW) / 2;
          const total = totals[i]!;
          const text = `${d.label}: ${series.map((s, k) => `${s.name} ${formatValue(d.values[k] ?? 0)}`).join(', ')}`;
          let acc = 0;
          return (
            <g key={d.label} className={styles.mark} data-testid="bar" {...bind(text, ((x + barW / 2) / W) * 100, (y(total) / H) * 100)}>
              {/* 빈 칸도 호버할 수 있게 투명 영역 */}
              <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {series.map((s, k) => {
                const v = d.values[k] ?? 0;
                const top = y(acc + v);
                const h = y(acc) - top;
                acc += v;
                return v > 0 ? <rect key={s.name} x={x} y={top} width={barW} height={h} fill={s.color} /> : null;
              })}
              {total > 0 && (
                <text className={styles.valueLabel} x={x + barW / 2} y={y(total) - 3} textAnchor="middle" data-testid="value-label">
                  {formatValue(total)}
                </text>
              )}
              {i % xLabelEvery === 0 && (
                <text className={styles.axisLabel} x={x + barW / 2} y={H - 6} textAnchor="middle">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />}
      <Tooltip tip={tip} />
    </div>
  );
}
