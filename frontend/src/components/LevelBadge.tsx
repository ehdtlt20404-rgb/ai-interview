import type { AnswerLevel } from '../api/types';
import { LEVEL_DEFINITION } from '../lib/levels';
import styles from './LevelBadge.module.css';

const LEVEL_CLASS: Record<AnswerLevel, string | undefined> = {
  L0: styles.red,
  L1: styles.red,
  L2: styles.orange,
  L3: styles.blue,
  L4: styles.green,
};

export function LevelBadge({ level }: { level: AnswerLevel | null }) {
  if (level === null) {
    return (
      <span className={`${styles.badge} ${styles.none}`} title="답변 수준 미분류 (꼬리질문 답변 등)">
        미분류
      </span>
    );
  }
  return (
    <span className={`${styles.badge} ${LEVEL_CLASS[level] ?? ''}`} title={LEVEL_DEFINITION[level]} data-level={level}>
      {level}
    </span>
  );
}
