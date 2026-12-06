import styles from './charts.module.css';
import { EMPTY_TEXT } from './chartUtils';
import type { TooltipState } from './useTooltip';

export function EmptyChart() {
  return <p className={styles.empty}>{EMPTY_TEXT}</p>;
}

export function Tooltip({ tip }: { tip: TooltipState | null }) {
  if (!tip) return null;
  return (
    <div role="tooltip" className={styles.tooltip} style={{ left: `${tip.x}%`, top: `${tip.y}%` }}>
      {tip.text}
    </div>
  );
}

export interface LegendItem {
  label: string;
  color: string;
}

export function Legend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={`${styles.legend} ${className ?? ''}`}>
      {items.map((it) => (
        <li key={it.label} className={styles.legendItem}>
          <span className={styles.swatch} style={{ background: it.color }} aria-hidden />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
