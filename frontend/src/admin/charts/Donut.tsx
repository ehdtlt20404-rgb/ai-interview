import styles from './charts.module.css';
import { EmptyChart, Tooltip } from './ChartParts';
import { pctText } from './chartUtils';
import { useTooltip } from './useTooltip';

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

const SIZE = 120;
const R = 44;
const STROKE = 20;
const C = 2 * Math.PI * R;

/** 도넛: 조각마다 stroke-dasharray 원. 옆 범례에 이름·건수·비율(%)을 글자로 */
export function Donut({ slices, title, centerText }: { slices: DonutSlice[]; title: string; centerText?: string }) {
  const { tip, bind } = useTooltip();
  const total = slices.reduce((a, s) => a + s.value, 0);
  if (total === 0) return <EmptyChart />;

  // 조각별 시작 위치(둘레 길이) = 앞 조각들의 누적
  const lens = slices.map((s) => (s.value / total) * C);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <div className={`${styles.chart} ${styles.donutWrap}`}>
      <svg className={styles.svg} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={title}>
        <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
          {slices.map((s, i) => {
            const len = lens[i]!;
            const start = starts[i]!;
            if (s.value === 0) return null;
            // 조각 가운데 각도 → 툴팁 위치
            const mid = ((start + len / 2) / C) * 2 * Math.PI - Math.PI / 2;
            const tx = ((SIZE / 2 + Math.cos(mid) * R) / SIZE) * 100;
            const ty = ((SIZE / 2 + Math.sin(mid) * R) / SIZE) * 100;
            return (
              <g key={s.label} className={styles.mark} data-testid="donut-slice" {...bind(`${s.label}: ${s.value}건 (${pctText(s.value / total)})`, tx, ty)}>
                <circle
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={R}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={STROKE}
                  strokeDasharray={`${len} ${C - len}`}
                  strokeDashoffset={-start}
                />
              </g>
            );
          })}
        </g>
        <text className={styles.donutCenter} x={SIZE / 2} y={SIZE / 2 + 5} textAnchor="middle">
          {centerText ?? total}
        </text>
      </svg>
      <ul className={`${styles.legend} ${styles.donutLegend}`}>
        {slices.map((s) => (
          <li key={s.label} className={styles.legendItem} data-testid="value-label">
            <span className={styles.swatch} style={{ background: s.color }} aria-hidden />
            {s.label} {s.value}건 · {pctText(s.value / total)}
          </li>
        ))}
      </ul>
      <Tooltip tip={tip} />
    </div>
  );
}
