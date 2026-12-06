import styles from './charts.module.css';
import { EmptyChart, Tooltip } from './ChartParts';
import { niceTicks } from './chartUtils';
import { useTooltip } from './useTooltip';

export interface HistogramBucket {
  from: number;
  to: number;
  count: number;
}

const W = 600;
const H = 200;
const PAD = { top: 18, right: 8, bottom: 22, left: 32 };

/** 점수 히스토그램: 구간(0~100)별 막대 + 합격선 점선. 합격선 이상 구간은 성공색 */
export function Histogram({ buckets, passScore, title }: { buckets: HistogramBucket[]; passScore: number; title: string }) {
  const { tip, bind } = useTooltip();
  if (buckets.length === 0 || buckets.every((b) => b.count === 0)) return <EmptyChart />;

  const ticks = niceTicks(Math.max(...buckets.map((b) => b.count)));
  const max = ticks[ticks.length - 1]!;
  const lo = buckets[0]!.from;
  const hi = buckets[buckets.length - 1]!.to;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / buckets.length;
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  // 합격선 위치: 구간 안에서 비례 (70 → 7번째 칸의 시작)
  const passIdx = buckets.findIndex((b) => passScore >= b.from && passScore <= b.to);
  const passX =
    passIdx < 0
      ? PAD.left + ((passScore - lo) / (hi - lo)) * plotW
      : PAD.left + slot * passIdx + ((passScore - buckets[passIdx]!.from) / (buckets[passIdx]!.to - buckets[passIdx]!.from + 1)) * slot;

  return (
    <div className={styles.chart}>
      <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {ticks.map((t) => (
          <g key={t}>
            <line className={styles.grid} x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text className={styles.axisLabel} x={PAD.left - 4} y={y(t) + 3} textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        <line className={styles.axis} x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} />
        {buckets.map((b, i) => {
          const x = PAD.left + slot * i + 2;
          const w = slot - 4;
          const range = `${b.from}~${b.to}점`;
          const passing = b.from >= passScore;
          return (
            <g key={b.from} className={styles.mark} data-testid="histogram-bucket" {...bind(`${range}: ${b.count}건`, ((x + w / 2) / W) * 100, (y(b.count) / H) * 100)}>
              <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {b.count > 0 && (
                <rect x={x} y={y(b.count)} width={w} height={y(0) - y(b.count)} fill={passing ? 'var(--c-success)' : 'var(--c-violet)'} />
              )}
              <text className={styles.valueLabel} x={x + w / 2} y={y(b.count) - 3} textAnchor="middle" data-testid="value-label">
                {b.count}
              </text>
              <text className={styles.axisLabel} x={x + w / 2} y={H - 6} textAnchor="middle">
                {b.from}
              </text>
            </g>
          );
        })}
        <line className={styles.passLine} x1={passX} x2={passX} y1={PAD.top - 6} y2={y(0)} data-testid="pass-line" />
        <text className={styles.passLabel} x={passX + 4} y={PAD.top - 6}>
          합격선 {passScore}
        </text>
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}
