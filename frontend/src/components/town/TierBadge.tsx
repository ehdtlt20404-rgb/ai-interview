import type { CompanyTier } from '../../api/types';
import { TIER_SHORT } from '../../game/config/buildings';
import styles from './TierBadge.module.css';

/** 규모 배지 (스타트업 #F59E0B / 중소 #10B981 / SI #6366F1 / 중견 #3B82F6 / 대기업 #EF4444 — 색은 토큰) */
export function TierBadge({ tier, label }: { tier: CompanyTier; label?: string }) {
  return (
    <span className={styles.badge} data-tier={tier}>
      {label ?? TIER_SHORT[tier]}
    </span>
  );
}
