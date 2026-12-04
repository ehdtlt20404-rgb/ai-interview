import { useEffect, useId, useRef } from 'react';

import type { Company } from '../api/types';
import { INTERVIEWER_PANELS } from '../game/character/interviewerPanels';
import { PASS_SCORE, TIER_INFO } from '../game/config/buildings';
import { matchRequiredSkills } from '../lib/skillMatch';
import styles from './PostingCard.module.css';

interface Props {
  company: Company;
  /** 내 이력서 스택 */
  mySkills: readonly string[];
  onStart: () => void;
  onClose: () => void;
}

/** 채용공고 카드 (마을 건물 문 앞 E). 면접은 여기서 시작한다 */
export function PostingCard({ company, mySkills, onStart, onClose }: Props) {
  const titleId = useId();
  const startRef = useRef<HTMLButtonElement>(null);
  const skills = matchRequiredSkills(company.requiredSkills, mySkills);
  const matched = skills.filter((s) => s.matched).length;
  const tier = TIER_INFO[company.tier];

  useEffect(() => {
    startRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <section
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.header}>
          <h2 id={titleId} className={styles.name}>
            {company.name}
          </h2>
          <span className={`${styles.badge} ${styles.tierBadge}`} data-tier={company.tier}>
            {company.tierLabel}
          </span>
          <span className={`${styles.badge} ${styles.domainBadge}`}>{company.domainLabel}</span>
        </header>

        <p className={styles.description}>{company.description}</p>
        <p className={styles.role}>
          <span className={styles.label}>모집 직무</span> {company.role}
        </p>

        <h3 className={styles.section}>필수 요건</h3>
        <ul className={styles.checklist} aria-label="필수 요건">
          {company.requirements.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>

        <h3 className={styles.section}>우대 사항</h3>
        <ul className={styles.preferred} aria-label="우대 사항">
          {company.preferred.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>

        <h3 className={styles.section}>
          필수 스택{' '}
          <span className={styles.matchCount} data-testid="skill-match">
            필수 스택 {matched}/{skills.length} 일치
          </span>
        </h3>
        <ul className={styles.chips} aria-label="필수 스택">
          {skills.map((s) => (
            <li key={s.skill} className={s.matched ? styles.chipMatched : styles.chip} data-matched={s.matched}>
              {s.matched ? '✓ ' : ''}
              {s.skill}
            </li>
          ))}
        </ul>

        <dl className={styles.guide} aria-label="면접 안내">
          <div>
            <dt>면접관</dt>
            <dd>{INTERVIEWER_PANELS[company.tier].length}명</dd>
          </div>
          <div>
            <dt>꼬리질문</dt>
            <dd>{tier.followUp}</dd>
          </div>
          <div>
            <dt>합격 기준</dt>
            <dd>{PASS_SCORE}점</dd>
          </div>
        </dl>

        <footer className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            닫기
          </button>
          <button ref={startRef} type="button" className={styles.primary} onClick={onStart}>
            면접 보기
          </button>
        </footer>
      </section>
    </div>
  );
}
