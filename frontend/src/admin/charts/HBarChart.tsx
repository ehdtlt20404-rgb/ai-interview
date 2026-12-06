import styles from './charts.module.css';
import { EmptyChart, Tooltip } from './ChartParts';
import { useTooltip } from './useTooltip';

export interface HBarDatum {
  key: string;
  label: string;
  value: number;
  /** 막대 끝 글자 (없으면 value) */
  valueText?: string;
  /** 툴팁에 덧붙일 설명 */
  detail?: string;
  color?: string;
}

const DEFAULT_W = 520;
const ROW = 24;
const LABEL_W = 110;
const DEFAULT_VALUE_W = 150;

/** 가로 막대: 왼쪽 이름, 막대, 오른쪽 값 글자. max를 주면 그 기준 (비율이면 1) */
export function HBarChart({
  data,
  title,
  max,
  color = 'var(--c-violet)',
  width: W = DEFAULT_W,
  valueWidth: VALUE_W = DEFAULT_VALUE_W,
}: {
  data: HBarDatum[];
  title: string;
  max?: number;
  color?: string;
  /** viewBox 너비 (넓은 카드용) */
  width?: number;
  /** 오른쪽 값 글자 칸 너비 */
  valueWidth?: number;
}) {
  const { tip, bind } = useTooltip();
  if (data.length === 0 || data.every((d) => d.value === 0)) return <EmptyChart />;
  const top = max ?? Math.max(...data.map((d) => d.value));
  const plotW = W - LABEL_W - VALUE_W;
  const H = data.length * ROW + 4;

  return (
    <div className={styles.chart}>
      <svg className={styles.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {data.map((d, i) => {
          const y = i * ROW + 2;
          const w = top > 0 ? Math.max(d.value > 0 ? 2 : 0, (d.value / top) * plotW) : 0;
          const valueText = d.valueText ?? String(d.value);
          const text = `${d.label}: ${valueText}${d.detail ? ` (${d.detail})` : ''}`;
          return (
            <g key={d.key} className={styles.mark} data-testid="hbar" {...bind(text, ((LABEL_W + w / 2) / W) * 100, (y / H) * 100)}>
              <rect x={0} y={y} width={W} height={ROW - 2} fill="transparent" />
              <text className={styles.axisLabel} x={LABEL_W - 8} y={y + ROW / 2 + 2} textAnchor="end" style={{ fontSize: 12 }}>
                {d.label}
              </text>
              <rect x={LABEL_W} y={y + 3} width={plotW} height={ROW - 8} fill="var(--c-panel-raised)" rx={2} />
              {w > 0 && <rect x={LABEL_W} y={y + 3} width={w} height={ROW - 8} fill={d.color ?? color} rx={2} />}
              <text className={styles.valueLabel} x={LABEL_W + plotW + 8} y={y + ROW / 2 + 2} style={{ fontSize: 12 }} data-testid="value-label">
                {valueText}
              </text>
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}
